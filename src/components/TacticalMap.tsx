"use client";

import { APILoadingStatus, APIProvider, AdvancedMarker, InfoWindow, Map, useApiLoadingStatus, useMap, type MapEvent } from "@vis.gl/react-google-maps";
import { Activity, ArrowUpRight, AudioLines, CheckCircle2, FileText, Globe2, MapPin, RotateCw, ShieldAlert, Square, Video } from "lucide-react";
import { Component, useCallback, useEffect, useEffectEvent, useRef, useState, type ReactNode } from "react";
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
        <div className="panel pointer-events-auto flex flex-wrap items-center gap-2.5 border-amber-200 bg-amber-50 p-2.5" role="region" aria-label="Protocol Zero approval">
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
        <div className="h-full w-full min-h-[420px] bg-white lg:min-h-0">
            {status === APILoadingStatus.LOADED && (
                <Map defaultCenter={scenarioCenter} defaultZoom={11} defaultTilt={0} mapId={process.env.NEXT_PUBLIC_GOOGLE_MAPS_MAP_ID}
                    colorScheme="LIGHT" backgroundColor="#ffffff" renderingType="VECTOR" gestureHandling="cooperative"
                    disableDefaultUI zoomControl onClick={() => onSelect(null)}
                    onTilesLoaded={event => { tilesLoaded.current = true; checkReadiness(event); }}
                    onMapCapabilitiesChanged={checkReadiness} className="h-full w-full min-h-[420px] lg:min-h-0">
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

export function TacticalMap() {
    const incidents = useSimulationStore(state => state.incidents).filter(isActiveAlert);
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

    const located = incidents.filter(incident => hasMapLocation(incident) && !incident.manual_trace_required);
    const selectedPin = located.find(incident => incident.id === focused);
    const target = located.find(incident => incident.id === mapView.incidentId);
    const selected = incidents.find(incident => incident.id === focused) ?? incidents.at(-1);
    const mapsUrl = selectedPin && incidentMapsUrl(selectedPin);
    const pending = selected?.auth_status === "PENDING" ? selected : incidents.find(incident => incident.auth_status === "PENDING");
    const activeAlerts = incidents.length;
    const globeReady = phase === "ready" && mode === "3d";
    const orbitSite = selectedPin ?? target;

    return (
        <div className="relative isolate flex h-full min-h-0 w-full flex-1 flex-col overflow-hidden bg-white">
            <div ref={panel} className="relative w-full min-h-[420px] flex-1 bg-white lg:min-h-0">
                {apiKey && watchingFailures && phase !== "failed" && (
                    <div ref={mapFrame} inert={phase !== "ready"} aria-hidden={phase !== "ready"} className={cn("absolute inset-0 isolate", phase !== "ready" && "pointer-events-none")}>
                        <APIProvider key={attempt} apiKey={apiKey} version="beta" language="en" onError={providerFailed}>
                            <MapBoundary key={mode} onFailure={failMode}>
                                {mode === "3d" ? (
                                    <PhotorealisticGlobe controls={globe} incidents={located} selected={selectedPin} target={target} view={mapView}
                                        onSelect={focus} onReady={ready} onFailure={failMode} onOrbitChange={setOrbiting} />
                                ) : (
                                    <InteractiveMap incidents={located} selected={selectedPin} target={target} onSelect={focus} onReady={ready}
                                        onFailure={failMode} onAuthorizationFailure={failAuthorization} />
                                )}
                            </MapBoundary>
                        </APIProvider>
                    </div>
                )}
                {phase !== "ready" && (
                    <div className="absolute inset-0 z-1 bg-white">
                        <TacticalSectorBoard incidents={incidents} selected={selected} onSelect={focus} onRetry={retry} loading={phase === "loading"}
                            configured={!!apiKey} freshTab={authorizationFailed && hasActiveExercise} />
                    </div>
                )}
                <div className="pointer-events-none absolute inset-x-3 top-3 z-10 flex flex-wrap items-center gap-1.5">
                    <span className="flex min-h-8 items-center gap-1.5 rounded-full border border-slate-200 bg-white px-2.5 text-xs font-bold text-slate-900 shadow-sm">
                        <Activity aria-hidden="true" className="size-3.5 text-teal-700" /> <span className="tabular-nums">{activeAlerts} {activeAlerts === 1 ? "Active Alert" : "Active Alerts"}</span>
                    </span>
                    {apiKey && phase !== "failed" && (
                        <div role="group" aria-label="Map view" className="pointer-events-auto flex rounded-full border border-slate-200 bg-white p-0.5 text-xs font-semibold shadow-sm">
                            {([["3d", "3D Globe", globeUnavailable], ["2d", "2D Map", !mapId]] as const).map(([value, label, disabled]) => (
                                <button key={value} type="button" aria-pressed={mode === value} disabled={disabled}
                                    title={disabled ? `${label} is unavailable here` : undefined} onClick={() => switchMode(value)}
                                    className={cn("min-h-7 rounded-full px-2.5 text-slate-700 hover:bg-slate-100 disabled:opacity-50",
                                        mode === value && "bg-teal-50 font-bold text-teal-900 hover:bg-teal-50")}>{label}</button>
                            ))}
                        </div>
                    )}
                    {globeReady && (
                        <>
                            <button type="button" className="ui-button pointer-events-auto min-h-8 px-2.5 py-1 text-xs shadow-sm" onClick={showGlobal}>
                                <Globe2 className="size-3.5" aria-hidden="true" /> Global View
                            </button>
                            {orbitSite && (
                                <button type="button" className="ui-button pointer-events-auto min-h-8 px-2.5 py-1 text-xs shadow-sm"
                                    onClick={() => orbiting ? globe.current?.stop() : globe.current?.orbit(orbitSite.location)}>
                                    {orbiting ? <Square className="size-3.5" aria-hidden="true" /> : <RotateCw className="size-3.5" aria-hidden="true" />}
                                    {orbiting ? "Stop Orbit" : "Orbit Site"}
                                </button>
                            )}
                        </>
                    )}
                </div>
                {globeReady && selectedPin?.priority === "CRITICAL" && (
                    <span className="pointer-events-none absolute bottom-10 left-3 z-10 rounded-full border border-red-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-red-900">
                        Illustrative 450 m ring
                    </span>
                )}
                {phase === "ready" && mapsUrl && (
                    <a href={mapsUrl} target="_blank" rel="noopener noreferrer" className="ui-button absolute right-3 bottom-10 z-10 min-h-8 px-2.5 py-1 text-xs text-blue-700 shadow-sm">
                        <ArrowUpRight className="size-3.5 shrink-0" /> Open in Google Maps
                    </a>
                )}
            </div>
            {pending && <div className="relative shrink-0 border-t border-outline bg-white px-3 py-2 sm:px-4"><ApprovalBanner incident={pending} /></div>}
        </div>
    );
}
