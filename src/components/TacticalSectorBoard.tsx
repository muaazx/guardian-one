"use client";

import { ArrowUpRight, Crosshair, LocateFixed, MapPin, RefreshCw } from "lucide-react";
import { useRef, useState } from "react";
import { approximateLocation } from "@/lib/humanize";
import { incidentMapsUrl, incidentTitle, hasMapLocation, priorityLabels, verificationLabel } from "@/lib/incident-display";
import { cn } from "@/lib/utils";
import type { Incident, Priority } from "@/lib/types";

export const pinColors: Record<Priority, string> = {
    CRITICAL: "bg-red-700",
    HIGH: "bg-amber-700",
    MEDIUM: "bg-blue-700",
    LOW: "bg-teal-700",
};

type Pin = { incident: Incident; x: number; y: number };

function plot(incidents: Incident[]) {
    const located = incidents.filter(incident => hasMapLocation(incident) && !incident.manual_trace_required);
    if (!located.length) return [];

    const latitudes = located.map(({ location }) => location.lat);
    const longitudes = located.map(({ location }) => location.lng);
    const south = Math.min(...latitudes);
    const west = Math.min(...longitudes);
    const latitudeSpan = Math.max(...latitudes) - south;
    const longitudeSpan = Math.max(...longitudes) - west;
    const height = Math.max(0.04, latitudeSpan);
    const width = Math.max(0.04, longitudeSpan);
    const groups = new Map<string, Pin[]>();

    for (const incident of located) {
        const x = 12 + (incident.location.lng - west + (width - longitudeSpan) / 2) / width * 76;
        const y = 88 - (incident.location.lat - south + (height - latitudeSpan) / 2) / height * 76;
        const key = `${Math.floor(x / 13)}:${Math.floor(y / 20)}`;
        const pin = { incident, x, y };
        const group = groups.get(key);
        if (group) group.push(pin);
        else groups.set(key, [pin]);
    }
    return [...groups.values()];
}

export function TacticalSectorBoard({ incidents, selected, onSelect, onRetry, loading, configured, freshTab, hud }: {
    incidents: Incident[];
    selected?: Incident;
    onSelect: (id: string) => void;
    onRetry: () => void;
    loading: boolean;
    configured: boolean;
    freshTab: boolean;
    hud: boolean;
}) {
    const groups = plot(incidents);
    const mapsUrl = selected && incidentMapsUrl(selected);
    const verification = verificationLabel(selected?.verification_status);
    const [offset, setOffset] = useState({ x: 0, y: 0 });
    const drag = useRef<{ id: number; x: number; y: number }>(null);

    return (
        <section aria-labelledby="sector-board-title" className="absolute inset-0 overflow-hidden bg-[#101e2b]">
            <div role="region" aria-label="Incident coordinate grid" tabIndex={0}
                className="sector-canvas absolute inset-0 touch-none cursor-grab outline-offset-[-3px] active:cursor-grabbing"
                style={{ backgroundPosition: `${offset.x}px ${offset.y}px` }}
                onPointerDown={event => {
                    if (event.button !== 0 || (event.target as HTMLElement).closest("button")) return;
                    event.currentTarget.setPointerCapture(event.pointerId);
                    drag.current = { id: event.pointerId, x: event.clientX - offset.x, y: event.clientY - offset.y };
                }}
                onPointerMove={event => {
                    const start = drag.current;
                    if (start?.id === event.pointerId) setOffset({ x: event.clientX - start.x, y: event.clientY - start.y });
                }}
                onLostPointerCapture={() => { drag.current = null; }}
                onKeyDown={event => {
                    if (event.target !== event.currentTarget) return;
                    const steps: Record<string, [number, number]> = { ArrowUp: [0, 24], ArrowDown: [0, -24], ArrowLeft: [24, 0], ArrowRight: [-24, 0] };
                    const step = steps[event.key];
                    if (!step) return;
                    event.preventDefault();
                    setOffset(position => ({ x: position.x + step[0], y: position.y + step[1] }));
                }}>
                <div className={cn("pointer-events-none absolute inset-x-0 inset-y-[9%]", hud && "lg:inset-x-[22%]")}
                    style={{ transform: `translate(${offset.x}px, ${offset.y}px)` }}>
                    {groups.map(group => {
                        const index = group.findIndex(pin => pin.incident.id === selected?.id);
                        const pin = group[index < 0 ? 0 : index];
                        const next = group[index < 0 ? 0 : (index + 1) % group.length];
                        const priority = pin.incident.priority;
                        const label = incidentTitle(pin.incident.id, pin.incident.category);

                        return (
                            <button key={group[0].incident.id} type="button" aria-pressed={index >= 0} title={label}
                                aria-label={group.length > 1 ? `Focus ${incidentTitle(next.incident.id, next.incident.category)} · ${group.length} nearby reports` : `Focus ${label}`}
                                onClick={() => onSelect(next.incident.id)} style={{ left: `${pin.x}%`, top: `${pin.y}%` }}
                                className={cn("pointer-events-auto absolute grid size-9 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border-2 border-white text-white shadow-lg transition-shadow hover:ring-2 hover:ring-teal-200 focus-visible:ring-2",
                                    priority ? pinColors[priority] : "bg-slate-600", index >= 0 && "z-10 ring-2 ring-teal-300 ring-offset-2 ring-offset-slate-900")}>
                                {group.length > 1 ? <span className="text-xs font-extrabold tabular-nums">{group.length}</span> : <MapPin className="size-4" />}
                            </button>
                        );
                    })}
                </div>
                {!groups.length && <p className="pointer-events-none absolute inset-x-4 top-[42%] text-center text-sm font-medium text-slate-200">
                    {loading ? "Connecting to Google Maps…" : "Located alerts will appear here."}
                </p>}
            </div>
            <details className={cn("hud-surface absolute z-20 w-max max-w-[calc(100%-2rem)] rounded-xl border",
                hud ? "top-[var(--hud-top)] left-1/2 -translate-x-1/2" : "top-3 right-3 sm:top-5 sm:right-5")}>
                <summary className="flex items-center gap-2 px-3 py-2 text-xs font-bold">
                    <Crosshair className="size-4 text-brand" /><h2 id="sector-board-title">Tactical Sector Board</h2>
                </summary>
                <div className="w-[min(19rem,calc(100vw-2rem))] space-y-3 border-t border-outline p-3">
                    <p className="text-xs text-slate-600">{loading ? "Connecting to Google Maps…" : "Drag to move the board. Choose a marker or report to focus it."}</p>
                    <div className="flex flex-wrap gap-2">
                        <button type="button" className="ui-button min-h-8 px-2 py-1 text-xs" onClick={() => setOffset({ x: 0, y: 0 })}>Center board</button>
                        {configured && !loading && <button type="button" className="ui-button min-h-8 px-2 py-1 text-xs" onClick={onRetry}
                            title={freshTab ? "Open a fresh map session in a new tab" : undefined}><RefreshCw className="size-3.5" /> Retry Embedded Map</button>}
                    </div>
                    {selected && (
                        <div className="rounded-lg border border-outline bg-white px-3 py-2" aria-label="Selected incident">
                            <p className="flex items-center gap-1.5 text-xs font-bold"><LocateFixed className="size-4 shrink-0 text-brand" />{incidentTitle(selected.id, selected.category)}</p>
                            <p className="mt-1 text-xs text-slate-600 tabular-nums">
                                {selected.manual_trace_required || !hasMapLocation(selected) ? approximateLocation : `${selected.location.lat.toFixed(5)}, ${selected.location.lng.toFixed(5)}`}
                            </p>
                            <span title={verification.description} className={cn("mt-1 pill", verification.tone)}>{verification.label}</span>
                            {mapsUrl && <a href={mapsUrl} target="_blank" rel="noopener noreferrer" className="ui-link mt-2 flex items-center gap-1.5"><ArrowUpRight className="size-3.5" /> Open in Google Maps</a>}
                        </div>
                    )}
                    {incidents.length > 0 && (
                        <div role="region" aria-label="Focus incident" tabIndex={0} className="max-h-[min(8rem,20dvh)] divide-y divide-outline overflow-y-auto overscroll-contain">
                            {incidents.toReversed().map(incident => {
                                const priority = incident.priority && priorityLabels[incident.priority];
                                return (
                                    <button type="button" key={incident.id} aria-pressed={incident.id === selected?.id} onClick={() => onSelect(incident.id)}
                                        className="flex w-full items-center justify-between gap-2 rounded-lg px-2 py-2 text-left text-xs font-semibold hover:bg-slate-100">
                                        <span>{incidentTitle(incident.id, incident.category)}</span>{priority && <span className={cn("pill", priority.tone)}>{priority.label}</span>}
                                    </button>
                                );
                            })}
                        </div>
                    )}
                </div>
            </details>
        </section>
    );
}
