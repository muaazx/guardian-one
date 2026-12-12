"use client";

import { APILoadingStatus, APIProvider, AdvancedMarker, InfoWindow, Map, useApiLoadingStatus, useMap, type MapEvent } from "@vis.gl/react-google-maps";
import { ArrowUpRight, AudioLines, CheckCircle2, FileText, Globe2, MapPin, RotateCw, ShieldAlert, Square, Video } from "lucide-react";
import { createPortal } from "react-dom";
import { Component, memo, useCallback, useEffect, useEffectEvent, useMemo, useRef, useState, type ReactNode } from "react";
import { dispatchedTeams, hasMapLocation, incidentMapsUrl, incidentTitle, priorityLabels, teamLabel, verificationLabel } from "@/lib/incident-display";
import { humanize, isActiveAlert, waitingApproval } from "@/lib/humanize";
import { useSimulationStore } from "@/lib/store";
import { requestOperation } from "@/lib/coordinate-request";
import { settleDemoWrites } from "@/lib/demo-sync";
import { watchGoogleMapsFailures } from "@/lib/google-maps-failures";
import { cn } from "@/lib/utils";
import type { Incident } from "@/lib/types";
import { PhotorealisticGlobe, type GlobeControls } from "./PhotorealisticGlobe";
import { pinColors, TacticalSectorBoard } from "./TacticalSectorBoard";

const scenarioCenter = { lat: 40.7128, lng: -74.006 };
type MapMode = "3d" | "2d";
type MapPhase = "loading" | "ready" | "failed";

function CameraFocus({ target }: { target?: Incident }) {
    const map = useMap();
    const latitude = target?.location.lat;
    const longitude = target?.location.lng;

    useEffect(() => {
        if (!map || latitude === undefined || longitude === undefined) return;
        const center = { lat: latitude, lng: longitude };
        if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
            map.moveCamera({ center, zoom: 13, tilt: 0 });
        } else {
            map.panTo(center);
            map.setZoom(13);
        }
    }, [map, target?.id, latitude, longitude]);

    return null;
}

function ApprovalBanner({ incident }: { incident: Incident }) {
    const time = useSimulationStore(state => state.time);
    const secondsLeft = incident.auth_timeout_at === undefined ? null : Math.max(0, Math.ceil(incident.auth_timeout_at - time));
    const team = teamLabel(incident.required_asset);

    async function decide(status: "APPROVED" | "DENIED") {
        const store = useSimulationStore.getState();
        const current = () => useSimulationStore.getState().incidents.find(item =>
            item.id === incident.id && item.storage_id === incident.storage_id && item.timestamp === incident.timestamp);
        if (current()?.auth_status !== "PENDING") return;

        useSimulationStore.setState(state => ({ pendingDispatchCount: state.pendingDispatchCount + 1 }));
        store.updateIncident(incident.id, { auth_status: status });

        try {
            await settleDemoWrites();
            const authorized = current();
            if (!authorized || authorized.auth_status !== status) return;
            const result = await requestOperation<Partial<Incident>>("dispatch", {
                incident: { ...authorized, skip_search_grounding: useSimulationStore.getState().skipSearchGrounding },
            });
            if (current()?.auth_status !== status) return;
            store.updateIncident(incident.id, { ...result, auth_status: status });
            store.addLog(`[PROTOCOL ZERO] ${status === "APPROVED" ? "Dispatch approved" : "Dispatch declined"} for ${incident.id}`);
        } catch {
            if (current()) store.showNotification("The decision could not be processed. Check the dispatch status.", "error");
        } finally {
            if (current()) useSimulationStore.setState(state => ({ pendingDispatchCount: Math.max(0, state.pendingDispatchCount - 1) }));
        }
    }

    return (
        <div className="panel tactical-approval pointer-events-auto flex flex-wrap items-center gap-2.5 border-amber-200 bg-amber-50 p-2.5" role="region" aria-label="Protocol Zero approval">
            <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-amber-100 text-amber-800"><ShieldAlert className="size-5" /></span>
            <div className="min-w-[8rem] flex-1">
                <h2 className="text-sm font-extrabold">{waitingApproval}{team ? ` · ${team}` : ""}</h2>
                {incident.id.startsWith("SOS-") && <span className="text-xs font-semibold text-amber-950">{incident.id}</span>}
                <p className="mt-0.5 text-xs text-amber-950">{incidentTitle(incident.id, incident.category)}{secondsLeft === 0 ? " · Awaiting operator decision" : secondsLeft !== null && ` · ${secondsLeft}s remaining`}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
                <button type="button" className="ui-button ui-primary px-2.5 text-xs" onClick={() => void decide("APPROVED")}><CheckCircle2 className="size-4" /> Approve Dispatch</button>
                <button type="button" className="ui-button border-amber-200 px-2.5 text-xs" onClick={() => void decide("DENIED")}>Decline</button>
            </div>
        </div>
    );
}


class MapBoundary extends Component<{ children: ReactNode; onFailure: () => void }, { failed: boolean }> {
    state = { failed: false };

    static getDerivedStateFromError() {
        return { failed: true };
    }

    componentDidCatch() {
        this.props.onFailure();
    }

    render() {
        return this.state.failed ? null : this.props.children;
    }
}

function InteractiveMap({ incidents, selected, target, onSelect, onReady, onFailure, onAuthorizationFailure }: {
    incidents: Incident[];
    selected?: Incident;
    target?: Incident;
    onSelect: (id: string | null) => void;
    onReady: () => void;
    onFailure: () => void;
    onAuthorizationFailure: () => void;
}) {
    const status = useApiLoadingStatus();
    const readyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
    const tilesLoaded = useRef(false);
    const hasSeenReady = useRef(false);

    useEffect(() => {
        // A remounted loader starts with its last status. A fresh script failure arrives via onError.
        if (status === APILoadingStatus.AUTH_FAILURE && typeof window.google?.maps?.Map === "function") {
            onAuthorizationFailure();
        }
    }, [status, onAuthorizationFailure]);

    useEffect(() => () => {
        if (readyTimer.current !== null) clearTimeout(readyTimer.current);
    }, []);

    function checkReadiness({ map }: MapEvent) {
        if (!tilesLoaded.current) return;
        const capabilities = map.getMapCapabilities();
        if (!capabilities?.isAdvancedMarkersAvailable) {
            if (readyTimer.current !== null) clearTimeout(readyTimer.current);
            readyTimer.current = null;
            if (hasSeenReady.current) onFailure();
            return;
        }
        if (!hasSeenReady.current && readyTimer.current === null) {
            // Give the SDK a paint cycle to surface an access error before showing the canvas.
            readyTimer.current = setTimeout(() => {
                hasSeenReady.current = true;
                onReady();
            }, 600);
        }
    }

    return (
        <div className="h-full w-full bg-white">
            {status === APILoadingStatus.LOADED && (
                <Map defaultCenter={scenarioCenter} defaultZoom={11} defaultTilt={0} mapId={process.env.NEXT_PUBLIC_GOOGLE_MAPS_MAP_ID}
                    colorScheme="LIGHT" backgroundColor="#ffffff" renderingType="VECTOR" gestureHandling="greedy"
                    disableDefaultUI zoomControl onClick={() => onSelect(null)}
                    onTilesLoaded={event => { tilesLoaded.current = true; checkReadiness(event); }}
                    onMapCapabilitiesChanged={checkReadiness} className="h-full w-full">
                    <CameraFocus target={target} />
                    {incidents.map(incident => {
                        const Icon = incident.type === "AUDIO" ? AudioLines : incident.type === "VIDEO" ? Video : incident.requires_human_auth ? ShieldAlert : FileText;
                        return (
                            <AdvancedMarker key={incident.id} position={incident.location} title={incidentTitle(incident.id, incident.category)}
                                onClick={() => onSelect(incident.id)} zIndex={incident.id === selected?.id ? 10 : 1}>
                                <span className={cn("grid size-9 place-items-center rounded-full border-2 border-white text-white shadow-panel", incident.priority ? pinColors[incident.priority] : "bg-slate-600", incident.id === selected?.id && "ring-2 ring-slate-900/40")}>
                                    <Icon className="size-4" />
                                </span>
                            </AdvancedMarker>
                        );
                    })}
                    {selected && (
                        <InfoWindow position={selected.location} pixelOffset={[0, -30]} onClose={() => onSelect(null)}>
                            <div className="w-52 space-y-2 px-1 pb-2 text-slate-900">
                                <h3 className="text-sm leading-tight font-extrabold">{incidentTitle(selected.id, selected.category)}</h3>
                                <div className="flex flex-wrap gap-1.5">
                                    {selected.priority && <span className={cn("pill", priorityLabels[selected.priority].tone)}>{priorityLabels[selected.priority].label}</span>}
                                    <span title={verificationLabel(selected.verification_status).description} className={cn("pill", verificationLabel(selected.verification_status).tone)}>{verificationLabel(selected.verification_status).label}</span>
                                </div>
                                <p className="flex items-start gap-1.5 text-xs leading-relaxed text-slate-600"><MapPin className="mt-0.5 size-3 shrink-0 text-brand" />{humanize(selected.extracted_address || selected.location.address, `${selected.location.lat.toFixed(4)}, ${selected.location.lng.toFixed(4)}`)}</p>
                                {!!dispatchedTeams(selected.assigned_assets).length && <p className="text-xs font-semibold">Teams: {dispatchedTeams(selected.assigned_assets).join(", ")}</p>}
                            </div>
                        </InfoWindow>
                    )}
                </Map>
            )}
        </div>
    );
}

function retryUnloadedSdk() {
    const maps = window.google?.maps;
    if (!maps || typeof maps.Map === "function") return;
    // The SDK bootstrap caches a rejected import promise. Clear only an incomplete load.
    for (const script of document.scripts) {
        const url = URL.canParse(script.src) ? new URL(script.src) : null;
        if (url?.origin === "https://maps.googleapis.com" && url.pathname === "/maps/api/js") script.remove();
    }
    Reflect.deleteProperty(maps, "importLibrary");
}

export const TacticalMap = memo(function TacticalMap({ intro, hud, dock, onMapSelect, onMapStatus }: {
    intro: boolean;
    hud: boolean;
    dock: HTMLElement | null;
    onMapSelect: () => void;
    onMapStatus: (message: string) => void;
}) {
    const reports = useSimulationStore(state => state.incidents);
    const incidents = useMemo(() => reports.filter(isActiveAlert), [reports]);
    const focused = useSimulationStore(state => state.focusedIncidentId);
    const mapView = useSimulationStore(state => state.mapView);
    const showGlobal = useSimulationStore(state => state.showGlobalMap);
    const hasActiveExercise = useSimulationStore(state => state.time > 0 || state.isPlaying || state.pendingDispatchCount > 0 || state.isVoiceProcessing);
    const focus = useSimulationStore(state => state.setFocusedIncidentId);
    const apiKey = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY;
    const mapId = process.env.NEXT_PUBLIC_GOOGLE_MAPS_MAP_ID;
    const [attempt, setAttempt] = useState(0);
    const [mode, setMode] = useState<MapMode>("3d");
    const [phase, setPhase] = useState<MapPhase>(apiKey ? "loading" : "failed");
    const [globeUnavailable, setGlobeUnavailable] = useState(false);
    const [authorizationFailed, setAuthorizationFailed] = useState(false);
    const [watchingFailures, setWatchingFailures] = useState(false);
    const [orbiting, setOrbiting] = useState(false);
    const panel = useRef<HTMLDivElement>(null);
    const mapFrame = useRef<HTMLDivElement>(null);
    const globe = useRef<GlobeControls>(null);
    const select = useCallback((id: string | null) => {
        if (id) onMapSelect();
        focus(id);
    }, [focus, onMapSelect]);
    const current = useRef({ attempt: 0, mode: "3d" as MapMode, failed: false });

    const failAll = useCallback(() => {
        current.current.failed = true;
        if (mapFrame.current) mapFrame.current.hidden = true;
        setOrbiting(false);
        setPhase("failed");
    }, []);
    const failAuthorization = useCallback(() => { setAuthorizationFailed(true); failAll(); }, [failAll]);

    const failMode = useCallback(() => {
        if (current.current.failed || current.current.mode !== mode || current.current.attempt !== attempt) return;
        if (mode === "3d" && mapId) {
            current.current.mode = "2d";
            setGlobeUnavailable(true);
            setOrbiting(false);
            setPhase("loading");
            setMode("2d");
        } else {
            failAll();
        }
    }, [mode, mapId, attempt, failAll]);

    const ready = useCallback(() => {
        if (!current.current.failed && current.current.mode === mode && current.current.attempt === attempt) setPhase("ready");
    }, [mode, attempt]);
    const resourceFailed = useEffectEvent(failMode);
    const providerFailed = useCallback(() => {
        if (current.current.attempt === attempt) failAll();
    }, [attempt, failAll]);

    useEffect(() => {
        if (!apiKey) return;
        const stop = watchGoogleMapsFailures(panel.current, failAuthorization, () => resourceFailed());
        setWatchingFailures(true);
        return stop;
    }, [apiKey, failAuthorization]);

    useEffect(() => {
        if (!watchingFailures || phase !== "loading") return;
        const timer = setTimeout(failMode, mode === "3d" ? 12_000 : 9_000);
        return () => clearTimeout(timer);
    }, [mode, attempt, phase, failMode, watchingFailures]);

    function retry() {
        if (authorizationFailed && typeof window.google?.maps?.importLibrary === "function") {
            // An initialized SDK caches authorization in the page. Keep an active exercise open.
            if (hasActiveExercise) window.open(window.location.href, "_blank", "noopener,noreferrer");
            else window.location.reload();
            return;
        }
        retryUnloadedSdk();
        const next = current.current.attempt + 1;
        current.current = { attempt: next, mode: "3d", failed: false };
        setAuthorizationFailed(false);
        setGlobeUnavailable(false);
        setOrbiting(false);
        setPhase("loading");
        setMode("3d");
        setAttempt(next);
    }

    function switchMode(next: MapMode) {
        if (mode === next || current.current.failed) return;
        globe.current?.stop();
        current.current.mode = next;
        setPhase("loading");
        setMode(next);
    }

    const located = useMemo(() => incidents.filter(incident => hasMapLocation(incident) && !incident.manual_trace_required), [incidents]);
    const selectedPin = located.find(incident => incident.id === focused);
    const target = located.find(incident => incident.id === mapView.incidentId);
    const selected = incidents.find(incident => incident.id === focused) ?? incidents.at(-1);
    const mapsUrl = selectedPin && incidentMapsUrl(selectedPin);
    const pending = selected?.auth_status === "PENDING" ? selected : incidents.find(incident => incident.auth_status === "PENDING");
    const globeReady = phase === "ready" && mode === "3d";
    const orbitSite = selectedPin;

    useEffect(() => {
        onMapStatus(phase === "failed" ? "Sector board ready" : phase === "loading" ? "Connecting to map" : mode === "3d" ? "3D globe ready" : "2D map ready");
    }, [mode, phase, onMapStatus]);

    return (
        <div ref={panel} className="absolute inset-0 isolate overflow-hidden bg-[#101e2b]">
                {apiKey && watchingFailures && phase !== "failed" && (
                    <div ref={mapFrame} inert={phase !== "ready"} aria-hidden={phase !== "ready"} className={cn("absolute inset-0 isolate", phase !== "ready" && "pointer-events-none")}>
                        <APIProvider key={attempt} apiKey={apiKey} version="beta" language="en" onError={providerFailed}>
                            <MapBoundary key={mode} onFailure={failMode}>
                                {mode === "3d" ? (
                                    <PhotorealisticGlobe controls={globe} incidents={located} selected={selectedPin} target={target} view={mapView}
                                        intro={intro} onSelect={select} onReady={ready} onFailure={failMode} onOrbitChange={setOrbiting} />
                                ) : (
                                    <InteractiveMap incidents={located} selected={selectedPin} target={target} onSelect={select} onReady={ready}
                                        onFailure={failMode} onAuthorizationFailure={failAuthorization} />
                                )}
                            </MapBoundary>
                        </APIProvider>
                    </div>
                )}
                {phase !== "ready" && (
                    <div className="absolute inset-0 z-1">
                        <TacticalSectorBoard incidents={incidents} selected={selected} onSelect={select} onRetry={retry} loading={phase === "loading"}
                            configured={!!apiKey} freshTab={authorizationFailed && hasActiveExercise} hud={hud} />
                    </div>
                )}
            {dock && createPortal(
                <>
                    {apiKey && phase !== "failed" && (
                        <div role="group" aria-label="Map view" className="tactical-segment flex items-center gap-0.5 rounded-lg border p-0.5">
                            {([["3d", "3D Globe", globeUnavailable], ["2d", "2D Map", !mapId]] as const).map(([value, label, disabled]) => (
                                <button key={value} type="button" aria-pressed={mode === value} disabled={disabled}
                                    title={disabled ? `${label} is unavailable here` : undefined} onClick={() => switchMode(value)}
                                    className={cn("tactical-mode min-h-8 whitespace-nowrap rounded-md px-2 text-xs font-semibold disabled:opacity-50")}>{label}</button>
                            ))}
                        </div>
                    )}
                    {globeReady && (
                        <>
                            <button type="button" className="ui-button hud-item" onClick={showGlobal}>
                                <Globe2 className="size-3.5" aria-hidden="true" /> Global View
                            </button>
                            {orbitSite && (
                                <button type="button" className="ui-button hud-item"
                                    onClick={() => orbiting ? globe.current?.stop() : globe.current?.orbit(orbitSite.location)}>
                                    {orbiting ? <Square className="size-3.5" aria-hidden="true" /> : <RotateCw className="size-3.5" aria-hidden="true" />}
                                    {orbiting ? "Stop Orbit" : "Orbit Site"}
                                </button>
                            )}
                        </>
                    )}
                    {phase === "ready" && mapsUrl && <a href={mapsUrl} target="_blank" rel="noopener noreferrer" className="ui-button hud-item"
                        aria-label="Open in Google Maps" title="Open in Google Maps"><ArrowUpRight className="size-3.5 shrink-0" /><span className="sr-only">Open in Google Maps</span></a>}
                </>, dock)}
            {hud && pending && (
                <div className="pointer-events-none absolute inset-x-2 bottom-[var(--hud-bottom)] z-10 mx-auto max-w-md lg:inset-x-[24%]">
                    <ApprovalBanner incident={pending} />
                </div>
            )}
            {hud && !pending && globeReady && selectedPin?.priority === "CRITICAL" && (
                <span className="tactical-chip pointer-events-none absolute bottom-[var(--hud-bottom)] left-1/2 z-10 -translate-x-1/2">
                    Illustrative 450 m ring
                </span>
            )}
        </div>
    );
});
