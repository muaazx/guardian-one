"use client";

import { APILoadingStatus, APIProvider, AdvancedMarker, InfoWindow, Map, useApiLoadingStatus, useMap, type MapEvent } from "@vis.gl/react-google-maps";
import { Activity, ArrowUpRight, AudioLines, CheckCircle2, FileText, MapPin, ShieldAlert, Video } from "lucide-react";
import { Component, useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { dispatchedTeams, hasMapLocation, incidentMapsUrl, incidentTitle, priorityLabels, teamLabel, verificationLabel } from "@/lib/incident-display";
import { useSimulationStore } from "@/lib/store";
import { requestOperation } from "@/lib/coordinate-request";
import { settleDemoWrites } from "@/lib/demo-sync";
import { cn } from "@/lib/utils";
import type { Incident } from "@/lib/types";
import { pinColors, TacticalSectorBoard } from "./TacticalSectorBoard";

const scenarioCenter = { lat: 40.7128, lng: -74.006 };
const mapTimeout = 9_000;
const googleErrorSelector = ".gm-err-container, .gm-err-message, .gm-err-content, [role='alertdialog'], [role='dialog'], .dismissButton";
const googleErrorText = /BillingNotEnabledMapError|Do you own this website\?|This page can.t load Google Maps correctly|For development purposes only/i;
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
        <div className="panel pointer-events-auto flex flex-wrap items-center gap-3 border-amber-200 bg-amber-50 p-3 sm:p-3.5" role="region" aria-label="Protocol Zero approval">
            <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-amber-100 text-amber-800"><ShieldAlert className="size-5" /></span>
            <div className="min-w-[8rem] flex-1">
                <h2 className="text-sm font-extrabold">Approval Needed{team ? ` · ${team}` : ""}</h2>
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
    const host = useRef<HTMLDivElement>(null);
    const readyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
    const tilesLoaded = useRef(false);
    const hasSeenReady = useRef(false);

    useEffect(() => {
        // The provider reports the SDK's window.gm_authFailure callback here.
        if (status === APILoadingStatus.AUTH_FAILURE) onAuthorizationFailure();
        else if (status === APILoadingStatus.FAILED) onFailure();
    }, [status, onFailure, onAuthorizationFailure]);

    useEffect(() => {
        const node = host.current;
        if (!node) return;
        // Some billing errors render an SDK notice without calling gm_authFailure.
        const checkNotice = () => {
            const notices = node.querySelectorAll(googleErrorSelector);
            const mapText = node.querySelector(".gm-style")?.textContent ?? "";
            if (googleErrorText.test(mapText) || Array.from(notices).some(notice => {
                const dialog = notice.closest("[role='dialog'], [role='alertdialog']") ?? notice.parentElement;
                return notice.matches(".gm-err-container, .gm-err-message, .gm-err-content") ||
                    googleErrorText.test(dialog?.textContent ?? notice.textContent ?? "");
            })) onAuthorizationFailure();
        };
        const observer = new MutationObserver(checkNotice);
        observer.observe(node, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ["class", "role"] });
        checkNotice();
        return () => {
            observer.disconnect();
            if (readyTimer.current !== null) clearTimeout(readyTimer.current);
        };
    }, [onAuthorizationFailure]);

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
        <div ref={host} className="h-full w-full min-h-[420px] bg-white">
            {status === APILoadingStatus.LOADED && (
                <Map defaultCenter={scenarioCenter} defaultZoom={11} defaultTilt={0} mapId={process.env.NEXT_PUBLIC_GOOGLE_MAPS_MAP_ID}
                    colorScheme="LIGHT" backgroundColor="#ffffff" renderingType="VECTOR" gestureHandling="cooperative"
                    disableDefaultUI zoomControl onClick={() => onSelect(null)}
                    onTilesLoaded={event => { tilesLoaded.current = true; checkReadiness(event); }}
                    onMapCapabilitiesChanged={checkReadiness} className="h-full w-full min-h-[420px]">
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
                                    <span className={cn("pill", verificationLabel(selected.verification_status).tone)}>{verificationLabel(selected.verification_status).label}</span>
                                </div>
                                <p className="flex items-start gap-1.5 text-xs leading-relaxed text-slate-600"><MapPin className="mt-0.5 size-3 shrink-0 text-brand" />{selected.extracted_address || selected.location.address || `${selected.location.lat.toFixed(4)}, ${selected.location.lng.toFixed(4)}`}</p>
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
    const incidents = useSimulationStore(state => state.incidents);
    const focused = useSimulationStore(state => state.focusedIncidentId);
    const hasActiveExercise = useSimulationStore(state => state.time > 0 || state.isPlaying || state.pendingDispatchCount > 0 || state.isVoiceProcessing);
    const spotlight = useSimulationStore(state => state.spotlightId);
    const focus = useSimulationStore(state => state.setFocusedIncidentId);
    const apiKey = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY;
    const mapId = process.env.NEXT_PUBLIC_GOOGLE_MAPS_MAP_ID;
    const [attempt, setAttempt] = useState(0);
    const [phase, setPhase] = useState<MapPhase>(apiKey && mapId ? "loading" : "failed");
    const [authorizationFailed, setAuthorizationFailed] = useState(false);
    const fail = useCallback(() => setPhase("failed"), []);
    const failAuthorization = useCallback(() => { setAuthorizationFailed(true); fail(); }, [fail]);
    const ready = useCallback(() => setPhase(previous => previous === "loading" ? "ready" : previous), []);

    useEffect(() => {
        if (phase !== "loading") return;
        const timer = setTimeout(fail, mapTimeout);
        return () => clearTimeout(timer);
    }, [attempt, phase, fail]);

    function retry() {
        if (authorizationFailed && typeof window.google?.maps?.Map === "function") {
            // An initialized SDK caches authorization in the page. Keep an active exercise open.
            if (hasActiveExercise) window.open(window.location.href, "_blank", "noopener,noreferrer");
            else window.location.reload();
            return;
        }
        retryUnloadedSdk();
        setAuthorizationFailed(false);
        setPhase("loading");
        setAttempt(value => value + 1);
    }

    const visible = incidents.filter(incident => hasMapLocation(incident) && !incident.manual_trace_required && (incident.status !== "PENDING" || incident.id === focused));
    const selectedPin = visible.find(incident => incident.id === focused);
    const cameraTarget = selectedPin ?? visible.find(incident => incident.id === spotlight);
    const selected = incidents.find(incident => incident.id === focused) ??
        incidents.find(incident => incident.id === spotlight) ?? incidents.at(-1);
    const mapsUrl = selectedPin && incidentMapsUrl(selectedPin);
    const pending = incidents.find(incident => incident.auth_status === "PENDING");
    const activeAlerts = incidents.filter(incident => incident.status !== "RESOLVED").length;

    return (
        <div className="relative isolate flex w-full flex-1 flex-col overflow-hidden bg-white">
            <div className="relative w-full min-h-[420px] flex-1 bg-white">
                {apiKey && mapId && phase !== "failed" && (
                    <div inert={phase !== "ready"} aria-hidden={phase !== "ready"} className={cn("absolute inset-0", phase !== "ready" && "pointer-events-none [clip-path:inset(100%)]")}>
                        <MapBoundary key={attempt} onFailure={fail}>
                            <APIProvider apiKey={apiKey} language="en" onError={fail}>
                                <InteractiveMap incidents={visible} selected={selectedPin} target={cameraTarget} onSelect={focus} onReady={ready} onFailure={fail} onAuthorizationFailure={failAuthorization} />
                            </APIProvider>
                        </MapBoundary>
                    </div>
                )}
                {phase !== "ready" && (
                    <TacticalSectorBoard incidents={incidents} selected={selected} onSelect={focus} onRetry={retry} loading={phase === "loading"} configured={!!(apiKey && mapId)} freshTab={authorizationFailed && hasActiveExercise} />
                )}
                <div className="pointer-events-none absolute top-4 left-4 z-10 flex items-center gap-2 rounded-full border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-900 shadow-sm">
                    <Activity aria-hidden="true" className="size-4 text-teal-700" /> <span className="tabular-nums">{activeAlerts} {activeAlerts === 1 ? "Active Alert" : "Active Alerts"}</span>
                </div>
                {phase === "ready" && mapsUrl && (
                    <a href={mapsUrl} target="_blank" rel="noopener noreferrer" className="ui-button absolute top-4 right-3 z-10 max-w-[50%] text-xs text-blue-700 shadow-sm">
                        <ArrowUpRight className="size-3.5 shrink-0" /> Open in Google Maps
                    </a>
                )}
            </div>
            {pending && <div className="relative shrink-0 border-t border-outline bg-white px-3 py-2.5 sm:px-5"><ApprovalBanner incident={pending} /></div>}
        </div>
    );
}
