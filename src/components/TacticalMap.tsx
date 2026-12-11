"use client";

import { APILoadingStatus, APIProvider, AdvancedMarker, InfoWindow, Map, useApiLoadingStatus, useMap } from "@vis.gl/react-google-maps";
import { Activity, ArrowUpRight, AudioLines, CheckCircle2, FileText, MapPin, ShieldAlert, Video } from "lucide-react";
import { useEffect, type ReactNode } from "react";
import { dispatchedTeams, hasMapLocation, incidentTitle, priorityLabels, teamLabel, verificationLabel } from "@/lib/incident-display";
import { useSimulationStore } from "@/lib/store";
import { cn } from "@/lib/utils";
import type { Incident } from "@/lib/types";

const scenarioCenter = { lat: 40.7128, lng: -74.006 };
const markerTones = {
    CRITICAL: "bg-red-600",
    HIGH: "bg-amber-600",
    MEDIUM: "bg-blue-600",
    LOW: "bg-teal-700",
};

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
    const update = useSimulationStore(state => state.updateIncident);
    const secondsLeft = incident.auth_timeout_at === undefined ? null : Math.max(0, Math.ceil(incident.auth_timeout_at - time));
    const team = teamLabel(incident.required_asset);

    return (
        <div className="panel pointer-events-auto flex flex-wrap items-center gap-3 border-amber-200 bg-amber-50 p-3 sm:p-3.5" role="region" aria-label="Protocol Zero approval">
            <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-amber-100 text-amber-800"><ShieldAlert className="size-5" /></span>
            <div className="min-w-[8rem] flex-1">
                <h2 className="text-sm font-extrabold">Approval Needed{team ? ` · ${team}` : ""}</h2>
                <p className="mt-0.5 text-xs text-amber-950">{incidentTitle(incident.id, incident.category)}{secondsLeft !== null && ` · ${secondsLeft}s remaining`}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
                <button type="button" className="ui-button ui-primary px-2.5 text-xs" onClick={() => update(incident.id, { auth_status: "APPROVED" })}><CheckCircle2 className="size-4" /> Approve Dispatch</button>
                <button type="button" className="ui-button border-amber-200 px-2.5 text-xs" onClick={() => update(incident.id, { auth_status: "DENIED" })}>Decline</button>
            </div>
        </div>
    );
}

function MapUnavailable({ incident }: { incident?: Incident }) {
    return (
        <div className="grid h-full place-items-center px-4 py-12 text-center">
            <div className="panel w-full max-w-xs space-y-2.5 p-5">
                <MapPin className="mx-auto size-5 text-brand" />
                <p className="font-heading text-sm font-bold">Interactive map unavailable</p>
                <p className="text-xs leading-relaxed text-slate-600">Emergency reports and dispatch approvals are still available.</p>
                {incident && (
                    <a className="ui-button text-blue-700" href={`https://www.google.com/maps/search/?api=1&query=${incident.location.lat},${incident.location.lng}`} target="_blank" rel="noopener noreferrer">
                        <ArrowUpRight className="size-4" /> Open in Google Maps
                    </a>
                )}
            </div>
        </div>
    );
}

function MapConnection({ incident, children }: { incident?: Incident; children: ReactNode }) {
    const status = useApiLoadingStatus();
    if (status === APILoadingStatus.AUTH_FAILURE || status === APILoadingStatus.FAILED) return <MapUnavailable incident={incident} />;
    if (status !== APILoadingStatus.LOADED) return <p role="status" className="grid h-full place-items-center text-sm text-slate-700">Loading map…</p>;
    return children;
}

export function TacticalMap() {
    const incidents = useSimulationStore(state => state.incidents);
    const focused = useSimulationStore(state => state.focusedIncidentId);
    const spotlight = useSimulationStore(state => state.spotlightId);
    const focus = useSimulationStore(state => state.setFocusedIncidentId);
    const apiKey = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY;
    const mapId = process.env.NEXT_PUBLIC_GOOGLE_MAPS_MAP_ID;
    const visible = incidents.filter(incident => hasMapLocation(incident) && !incident.manual_trace_required && (incident.status !== "PENDING" || incident.id === focused));
    const selected = visible.find(incident => incident.id === focused);
    const cameraTarget = selected ?? visible.find(incident => incident.id === spotlight);
    const pending = incidents.find(incident => incident.auth_status === "PENDING");
    const activeAlerts = incidents.filter(incident => incident.status !== "RESOLVED").length;

    return (
        <div className="absolute inset-0 isolate overflow-hidden bg-[#e9f1ed]">
            {apiKey && mapId ? (
                <APIProvider apiKey={apiKey}>
                    <MapConnection incident={cameraTarget ?? visible[0]}>
                        <Map
                            defaultCenter={scenarioCenter}
                            defaultZoom={11}
                            defaultTilt={0}
                            mapId={mapId}
                            colorScheme="LIGHT"
                            renderingType="VECTOR"
                            gestureHandling="cooperative"
                            disableDefaultUI
                            zoomControl
                            onClick={() => focus(null)}
                            className="h-full w-full"
                        >
                            <CameraFocus target={cameraTarget} />
                            {visible.map(incident => {
                                const Icon = incident.type === "AUDIO" ? AudioLines : incident.type === "VIDEO" ? Video : incident.requires_human_auth ? ShieldAlert : FileText;
                                return (
                                    <AdvancedMarker key={incident.id} position={incident.location} title={incidentTitle(incident.id, incident.category)}
                                        onClick={() => focus(incident.id)} zIndex={incident.id === focused ? 10 : 1}>
                                        <span className={cn("grid size-9 place-items-center rounded-full border-[2.5px] border-white text-white shadow-[0_3px_8px_#0f172a55]", incident.priority ? markerTones[incident.priority] : "bg-slate-600", incident.id === focused && "ring-2 ring-slate-900/25")}>
                                            <Icon className="size-4" />
                                        </span>
                                    </AdvancedMarker>
                                );
                            })}
                            {selected && (
                                <InfoWindow position={selected.location} pixelOffset={[0, -30]} onClose={() => focus(null)}>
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
                    </MapConnection>
                </APIProvider>
            ) : <MapUnavailable incident={cameraTarget ?? visible[0]} />}
            <div className="panel pointer-events-none absolute top-4 left-4 flex items-center gap-2 rounded-full px-3 py-2 text-xs font-bold text-slate-700 shadow-panel sm:left-5">
                <Activity className="size-4 text-brand" /> <span className="tabular-nums">{activeAlerts} {activeAlerts === 1 ? "Active Alert" : "Active Alerts"}</span>
            </div>
            {selected && (
                <a href={`https://www.google.com/maps/search/?api=1&query=${selected.location.lat},${selected.location.lng}`}
                    target="_blank" rel="noopener noreferrer" className="ui-button absolute top-4 right-3 max-w-[50%] bg-white text-xs text-blue-700 shadow-panel sm:right-5">
                    <ArrowUpRight className="size-3.5 shrink-0" /> Open in Google Maps
                </a>
            )}
            {pending && <div className="pointer-events-none absolute right-14 bottom-8 left-3 sm:left-5"><ApprovalBanner incident={pending} /></div>}
        </div>
    );
}
