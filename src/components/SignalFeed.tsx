"use client";

import { Activity, CirclePlay, FileText, MapPin, PanelLeftClose, Radio, X } from "lucide-react";
import { memo, useRef, useState } from "react";
import { approximateLocation, humanize, isActiveAlert, quickEstimate, waitingApproval } from "@/lib/humanize";
import { useSimulationStore } from "@/lib/store";
import { dispatchedTeams, hasMapLocation, incidentTitle, priorityLabels, signalSummary, timeLabel, verificationLabel, words } from "@/lib/incident-display";
import { responseLabel, reviewLabel } from "@/lib/mission-progress";
import { cn } from "@/lib/utils";
import type { Incident } from "@/lib/types";

type FeedFilter = "All" | "Urgent" | "In Queue";

function canPlayMedia(incident: Incident) {
    if (incident.id.startsWith("SOS-")) return false;
    const type = incident.type?.toLowerCase();
    if (type !== "audio" && type !== "video" && type !== "image") return false;
    return /^\/(?!\/)|^https:\/\//i.test(incident.raw_input) || incident.raw_input.startsWith(`data:${type}/`);
}

function isReviewing(incident: Incident) {
    return incident.status === "ANALYZING" || incident.auth_status === "PENDING";
}

export const SignalFeed = memo(function SignalFeed({ onCollapse }: { onCollapse: () => void }) {
    const incidents = useSimulationStore(state => state.incidents).filter(isActiveAlert);
    const playing = useSimulationStore(state => state.isPlaying);
    const focus = useSimulationStore(state => state.setFocusedIncidentId);
    const focused = useSimulationStore(state => state.focusedIncidentId);
    const spotlight = useSimulationStore(state => state.spotlightId);
    const progress = useSimulationStore(state => state.missionProgress);
    const [filter, setFilter] = useState<FeedFilter>("All");
    const [source, setSource] = useState<Incident | null>(null);
    const dialog = useRef<HTMLDialogElement>(null);

    const urgentCount = incidents.filter(incident => incident.priority === "CRITICAL").length;
    const queuedCount = incidents.filter(incident => incident.status === "PENDING").length;
    const visible = incidents.filter(incident => filter === "All" ||
        (filter === "Urgent" && incident.priority === "CRITICAL") ||
        (filter === "In Queue" && incident.status === "PENDING")).toReversed();
    const reviewing = visible.filter(isReviewing);
    const active = reviewing.find(incident => incident.id === spotlight) ?? reviewing[0];
    const otherReviews = reviewing.filter(incident => incident.id !== active?.id);
    const incoming = visible.filter(incident => !isReviewing(incident));

    function renderIncident(incident: Incident, compact = false) {
        const title = incidentTitle(incident.id, incident.category);
        const priority = incident.priority && priorityLabels[incident.priority];
        const isSOS = incident.id.startsWith("SOS-");
        const verification = verificationLabel(incident.verification_status);
        const hasMedia = canPlayMedia(incident);
        const originalReport = incident.original_report || incident.raw_input;
        const showOriginal = !hasMedia && !!originalReport.trim() && !/^(?:data:|\/SeedData\/)/i.test(originalReport);
        const location = humanize(incident.extracted_address || incident.location.address);
        const teams = dispatchedTeams(incident.assigned_assets);
        const stage = incident.auth_status === "PENDING" ? "approval" : incident.status === "ANALYZING"
            ? (progress?.id === incident.id && progress.phase === "outlook" ? "outlook" : "review") : teams.length ? "assigned"
            : progress?.id === incident.id && progress.phase === "response" ? "ready" : "queued";
        return (
            <article key={incident.id} data-stage={stage} className={cn("panel incident-card space-y-2 p-3", compact && "p-2.5", isReviewing(incident) && "border-blue-200", incident.id === focused && "border-brand ring-1 ring-brand")}>
                <div className="flex flex-wrap items-center gap-1.5">
                    {priority && <span className={cn("pill", priority.tone)}>{priority.label}</span>}
                    {incident.auth_status === "PENDING" ? <span className="pill bg-amber-50 text-amber-900">{waitingApproval}</span> :
                        incident.status === "ANALYZING" ? <span key={stage} className="pill brief-transition bg-blue-50 text-blue-800">{stage === "outlook" ? "Checking outlook" : reviewLabel(incident.type)}</span> :
                        incident.status === "PENDING" ? <span className="pill bg-slate-100 text-slate-700">In queue</span> :
                        <span title={verification.description} className={cn("pill", verification.tone)}>{verification.label}</span>}
                    {stage === "ready" && <span className="pill brief-transition bg-emerald-50 text-emerald-800">Review complete</span>}
                    {stage === "assigned" && <span className="pill brief-transition bg-emerald-50 text-emerald-800">{responseLabel(incident)}</span>}
                    {incident.analysis_mode === "RATE_LIMITED_FALLBACK" && <span className="pill bg-amber-50 text-amber-900">{quickEstimate}</span>}
                    <time dateTime={incident.timestamp} className="ml-auto text-xs text-slate-500 tabular-nums">{timeLabel(incident.timestamp)}</time>
                </div>
                <h3 className="text-sm leading-snug font-extrabold text-slate-900">{title}</h3>
                {isSOS && <p className="text-xs font-medium text-slate-600">{incident.id}</p>}
                {(!compact || isSOS) && incident.analysis_mode !== "RATE_LIMITED_FALLBACK" && <p className="line-clamp-2 text-[13px] leading-relaxed text-slate-600">{signalSummary(incident)}</p>}
                <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-outline pt-2.5">
                    <button type="button" aria-pressed={incident.id === focused} className="ui-link inline-flex items-center gap-1.5" onClick={() => {
                            focus(incident.id);
                        }}>
                            <MapPin className="size-3.5" /> {hasMapLocation(incident) && !incident.manual_trace_required ? "Show on Map" : "Select report"}
                        </button>
                    {hasMedia && (
                        <button type="button" className="ui-link inline-flex items-center gap-1.5" onClick={() => {
                            setSource(incident);
                            dialog.current?.showModal();
                        }}>
                            {hasMedia && incident.type !== "IMAGE" ? <CirclePlay className="size-3.5" /> : <FileText className="size-3.5" />}
                            {incident.type === "IMAGE" ? "View Image" : "Play Clip"}
                        </button>
                    )}
                </div>
                <details className="border-t border-outline pt-2">
                    <summary className="text-xs font-bold text-slate-600 hover:text-brand">View incident details</summary>
                    <div className="mt-2 space-y-2 text-[13px] leading-relaxed text-slate-600">
                        {location && <p><strong>Location</strong> {location}</p>}
                        {incident.manual_trace_required && <p className="text-amber-900">{approximateLocation}</p>}
                        {incident.conflicting_location && <p>Possible alternate location: {humanize(incident.conflicting_location.address, approximateLocation)}</p>}
                        {incident.people_safety && <p>{words(incident.people_safety)}</p>}
                        {teams.length > 0 && <p><strong>Teams</strong> {teams.join(", ")}</p>}
                        {incident.auth_status === "DENIED" && <p>Dispatch declined.</p>}
                        {showOriginal && <div><p className="font-semibold">Original report</p><p dir="auto" className="whitespace-pre-wrap wrap-anywhere">{originalReport}</p></div>}
                    </div>
                </details>
            </article>
        );
    }

    return (
        <>
            <div className="shrink-0 border-b border-outline bg-white/70 px-3 pt-3 pb-2.5">
                <div className="flex items-center justify-between gap-2">
                    <h2 className="text-base font-extrabold tracking-tight">Emergency Feed</h2>
                    <div className="flex items-center gap-1.5"><span className="pill bg-emerald-50 text-emerald-800"><span className="size-1.5 rounded-full bg-emerald-600" /> Live</span>
                        <button type="button" onClick={onCollapse} className="ui-button min-h-7 px-2 py-1" aria-label="Collapse Emergency Feed"><PanelLeftClose className="size-4" /></button></div>
                </div>
                <div aria-label="Filter emergency feed" className="mt-2 flex flex-wrap gap-1.5">
                    {([["All", incidents.length], ["Urgent", urgentCount], ["In Queue", queuedCount]] as const).map(([label, count]) => (
                        <button type="button" key={label} aria-pressed={filter === label} onClick={() => setFilter(label)} className={cn(
                            "rounded-full border px-2.5 py-1.5 text-xs font-bold transition-colors",
                            filter === label ? "border-teal-200 bg-teal-50 text-teal-900" : "border-outline bg-white text-slate-600 hover:bg-slate-100",
                        )}>{label} <span className="tabular-nums">({count})</span></button>
                    ))}
                </div>
            </div>
            {active && (
                <section aria-label="Active review" tabIndex={0} className="max-h-[44%] shrink-0 space-y-1.5 overflow-y-auto overscroll-contain border-b border-outline px-4 py-2.5">
                    <h3 className="flex items-center gap-1.5 text-xs font-bold text-slate-600"><Activity className="size-3.5 text-blue-700" /> Reviewing Now</h3>
                    {renderIncident(active, true)}
                </section>
            )}
            <div role="region" aria-label="Incident reports" tabIndex={0} className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain px-4 py-3">
                {!visible.length && (
                    <div className="panel flex min-h-44 flex-col items-center justify-center px-5 py-6 text-center">
                        <span className="mb-3 grid size-10 place-items-center rounded-xl bg-teal-50 text-brand"><Radio className="size-5" /></span>
                        <p className="font-heading text-sm font-bold">{incidents.length ? "No matching reports" : "Waiting for emergency reports"}</p>
                        <p className="mt-1 text-xs leading-relaxed text-slate-600">
                            {incidents.length ? "Choose another filter to see more incidents." : playing ? "Incoming reports will appear as they arrive." : "Start the simulation to see the first report."}
                        </p>
                    </div>
                )}
                {otherReviews.length > 0 && <section className="space-y-2"><h3 className="text-xs font-bold text-slate-600">Other Reviews</h3>{otherReviews.map(incident => renderIncident(incident))}</section>}
                {incoming.length > 0 && <section className="space-y-2.5"><h3 className="text-xs font-bold text-slate-600">Incoming Reports</h3>{incoming.map(incident => renderIncident(incident))}</section>}
            </div>
            <dialog ref={dialog} onClose={() => setSource(null)} aria-labelledby="source-title" className="media-dialog panel fixed inset-0 m-auto w-[calc(100%-2rem)] max-w-xl overflow-auto text-slate-900">
                {source && (
                    <>
                        <div className="flex items-center justify-between gap-3 border-b border-outline px-5 py-3">
                            <h2 id="source-title" className="text-base font-extrabold">{incidentTitle(source.id, source.category)}</h2>
                            <button type="button" className="ui-button" aria-label="Close report source" onClick={() => dialog.current?.close()}><X className="size-4" /></button>
                        </div>
                        <div className="p-5">
                            {source.type === "VIDEO" && canPlayMedia(source) ? <video controls autoPlay className="aspect-video w-full rounded-xl bg-slate-900" src={source.raw_input} /> :
                                source.type === "AUDIO" && canPlayMedia(source) ? <audio controls autoPlay className="w-full" src={source.raw_input} /> :
                                source.type === "IMAGE" && canPlayMedia(source) ? <img alt={incidentTitle(source.id, source.category)} src={source.raw_input} className="max-h-[65dvh] w-full object-contain" /> :
                                <p className="max-h-[65dvh] overflow-y-auto text-sm leading-relaxed whitespace-pre-wrap text-slate-700">{source.raw_input}</p>}
                        </div>
                    </>
                )}
            </dialog>
        </>
    );
});
