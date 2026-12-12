"use client";

import { ArrowUpRight, Crosshair, LocateFixed, MapPin, RefreshCw } from "lucide-react";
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

export function TacticalSectorBoard({ incidents, selected, onSelect, onRetry, loading, configured, freshTab }: {
    incidents: Incident[];
    selected?: Incident;
    onSelect: (id: string) => void;
    onRetry: () => void;
    loading: boolean;
    configured: boolean;
    freshTab: boolean;
}) {
    const groups = plot(incidents);
    const mapsUrl = selected && incidentMapsUrl(selected);
    const selectedPriority = selected?.priority && priorityLabels[selected.priority];
    const verification = verificationLabel(selected?.verification_status);

    return (
        <div aria-labelledby="sector-board-title" className="absolute inset-x-0 top-14 bottom-0 flex min-h-0 flex-col bg-white px-3 pt-1 pb-3 sm:px-4">
            <div className="mx-auto flex min-h-0 w-full max-w-3xl flex-1 flex-col gap-2.5">
                <header className="flex shrink-0 flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0 flex-1">
                        <h2 id="sector-board-title" className="flex items-center gap-2 text-base font-extrabold"><Crosshair className="size-[18px] text-brand" /> Tactical Sector Board</h2>
                        <p role="status" className="mt-1 text-xs text-slate-600">
                            {loading ? "Connecting to Google Maps…" : configured ? "Showing incident positions while the interactive map is unavailable." : "Showing incident positions on the sector board."}
                        </p>
                    </div>
                    {configured && !loading && <button type="button" className="ui-button min-h-8 shrink-0 px-2.5 py-1 text-xs" onClick={onRetry} title={freshTab ? "Open a fresh map session in a new tab" : undefined}><RefreshCw className="size-3.5" /> Retry Embedded Map</button>}
                </header>
                <div role="region" aria-label="Sector details" tabIndex={0} className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto overscroll-contain px-px pb-px">
                    <div aria-label="Incident coordinate grid" className="panel relative isolate min-h-36 flex-1 overflow-hidden bg-[#f6fbf9] [background-image:linear-gradient(#d7e9e4_1px,transparent_1px),linear-gradient(90deg,#d7e9e4_1px,transparent_1px)] [background-size:36px_36px] sm:min-h-40">
                        <span className="absolute top-2 left-2 rounded bg-white px-2 py-1 text-[11px] font-bold text-slate-600">Coordinate grid · North ↑</span>
                        {groups.length === 0 && <p className="absolute inset-x-4 top-1/2 -translate-y-1/2 text-center text-sm font-semibold text-slate-700">Located incidents will appear here.</p>}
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
                                    className={cn("absolute grid size-9 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border-2 border-white text-white shadow-panel transition-shadow hover:ring-2 hover:ring-slate-600 focus-visible:ring-2",
                                        priority ? pinColors[priority] : "bg-slate-600", index >= 0 && "z-10 ring-2 ring-brand ring-offset-2")}>
                                    {group.length > 1 ? <span className="text-xs font-extrabold tabular-nums">{group.length}</span> : <MapPin className="size-4" />}
                                </button>
                            );
                        })}
                    </div>
                    {selected && (
                        <div className="panel flex shrink-0 flex-wrap items-center justify-between gap-2 px-3 py-2" aria-label="Selected incident">
                            <div className="min-w-0">
                                <p className="flex items-center gap-1.5 text-sm font-bold"><LocateFixed className="size-4 shrink-0 text-brand" /> {incidentTitle(selected.id, selected.category)}</p>
                                <p className="mt-1 text-xs text-slate-600 tabular-nums">
                                    {selected.manual_trace_required || !hasMapLocation(selected) ? approximateLocation : `${selected.location.lat.toFixed(5)}, ${selected.location.lng.toFixed(5)}`}
                                </p>
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5">
                                {selectedPriority && <span className={cn("pill", selectedPriority.tone)}>{selectedPriority.label}</span>}
                                <span title={verification.description} className={cn("pill", verification.tone)}>{verification.label}</span>
                                {mapsUrl && <a href={mapsUrl} target="_blank" rel="noopener noreferrer" className="ui-button min-h-8 px-2 py-1 text-xs text-blue-700"><ArrowUpRight className="size-3.5" /> Open in Google Maps</a>}
                            </div>
                        </div>
                    )}
                    {incidents.length > 0 && (
                        <div role="region" aria-label="Focus incident" tabIndex={0} className="panel max-h-32 shrink-0 divide-y divide-outline overflow-y-auto overscroll-contain">
                            {incidents.toReversed().map(incident => {
                                const priority = incident.priority && priorityLabels[incident.priority];
                                return (
                                    <button type="button" key={incident.id} aria-pressed={incident.id === selected?.id} onClick={() => onSelect(incident.id)}
                                        className={cn("flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs font-semibold hover:bg-slate-50", incident.id === selected?.id && "bg-teal-50 text-teal-950")}>
                                        <span className="flex min-w-0 items-center gap-2"><MapPin className="size-3.5 shrink-0 text-brand" /><span>{incidentTitle(incident.id, incident.category)}</span></span>
                                        {priority && <span className={cn("pill", priority.tone)}>{priority.label}</span>}
                                    </button>
                                );
                            })}
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}
