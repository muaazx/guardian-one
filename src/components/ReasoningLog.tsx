"use client";

import { Activity, CheckCircle2, CircleHelp, Clock3, Sparkles } from "lucide-react";
import { IncidentConditions } from "./IncidentConditions";
import { VoiceReplyCard } from "./VoiceReplyCard";
import { CommanderControls } from "./CommanderControls";
import { useSimulationStore } from "@/lib/store";
import { incidentTitle, timeLabel, verificationLabel } from "@/lib/incident-display";
import { cn } from "@/lib/utils";

export function ReasoningLog() {
    const incidents = useSimulationStore(state => state.incidents);
    const spotlight = useSimulationStore(state => state.spotlightId);
    const focused = useSimulationStore(state => state.focusedIncidentId);
    const stream = useSimulationStore(state => state.rawThinkingProcess);
    const activeModel = useSimulationStore(state => state.activeModel);
    const voiceProcessing = useSimulationStore(state => state.isVoiceProcessing);

    const incident = incidents.find(item => item.id === focused) ??
        incidents.find(item => item.id === spotlight) ??
        incidents.find(item => item.auth_status === "PENDING") ??
        incidents.findLast(item => item.status !== "PENDING");
    const reviewing = incident?.status === "ANALYZING";
    const model = (reviewing ? activeModel : incident?.model_id)?.replace(/^gemini-/, "Gemini ").replace(/-(?=[a-z])/g, " ");
    const verification = verificationLabel(incident?.verification_status);
    const activity = incidents.map(item => {
        const timestamp = item.backup_requested_at || item.acknowledged_at || item.timestamp;
        const label = item.backup_requested ? "Backup requested"
            : item.responder_status === "EN_ROUTE" ? "Team en route"
            : item.auth_status === "APPROVED" ? "Dispatch approved"
            : item.auth_status === "DENIED" ? "Dispatch declined"
            : item.auth_status === "PENDING" ? "Awaiting approval"
            : item.status === "ANALYZING" ? "Reviewing"
            : item.status === "PENDING" ? "Report received" : "Review complete";
        return { item, timestamp, label };
    }).sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp)).slice(0, 8);

    return (
        <>
            <div className="flex shrink-0 items-center justify-between gap-2 border-b border-outline bg-white/70 px-4 py-3">
                <h2 className="flex items-center gap-2 text-base font-extrabold tracking-tight"><Sparkles className="size-[18px] text-brand" /> AI Assistant</h2>
                {incident && (reviewing ? <span className="pill bg-blue-50 text-blue-800">Reviewing</span> :
                    <span className={cn("pill", verification.tone)}>{incident.verification_status === "VERIFIED" && <CheckCircle2 className="size-3.5" />}{verification.label}</span>)}
            </div>
            <div className="grid min-h-0 flex-1 grid-rows-[minmax(0,0.9fr)_minmax(0,1.1fr)] gap-3 overflow-hidden px-4 py-3">
                <section aria-labelledby="ai-why" className="flex min-h-0 flex-col gap-2">
                    <h3 id="ai-why" className="shrink-0 text-sm font-extrabold">Why AI Flagged This</h3>
                    <div role="region" aria-label="Assessment details" tabIndex={0} className="panel min-h-0 overflow-y-auto overscroll-contain p-3 wrap-anywhere">
                        <VoiceReplyCard />
                        {incident ? (
                            <>
                                <p className="mb-2 text-sm font-bold">{incidentTitle(incident.id, incident.category)}</p>
                                {(incident.transcript_context || voiceProcessing) && <p className="mb-2 rounded-lg bg-teal-50 p-2 text-xs text-teal-900">{incident.transcript_context ?? "Applying your voice command…"}</p>}
                                {reviewing ? (
                                    <p aria-live="polite" className="text-[13px] leading-relaxed whitespace-pre-line text-slate-700">{(incident.id === spotlight && stream) || "Reviewing this report and checking available evidence…"}</p>
                                ) : incident.display_reasoning?.length ? (
                                    <ul className="space-y-2">{incident.display_reasoning.map((item, index) => (
                                        <li key={index} className="flex gap-2.5 text-[13px] leading-relaxed text-slate-700"><span aria-hidden="true" className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-teal-50 text-[10px] font-bold text-brand">{index + 1}</span>{item}</li>
                                    ))}</ul>
                                ) : <p className="text-[13px] leading-relaxed whitespace-pre-line text-slate-700">{incident.reasoning_trace || "Assessment will appear after the report is reviewed."}</p>}
                                {incident.original_report && incident.original_report !== incident.english_report && <details className="my-2 text-xs"><summary>Original SOS report</summary><p dir="auto" className="whitespace-pre-wrap">{incident.original_report}</p></details>}
                                <div className="mt-2"><IncidentConditions incident={incident} /></div>
                                {model && <p className="mt-3 border-t border-outline pt-2 text-xs font-medium text-slate-500">Powered by {model}</p>}
                            </>
                        ) : <p className="flex items-start gap-2 text-[13px] leading-relaxed text-slate-600"><CircleHelp className="mt-0.5 size-4 shrink-0 text-brand" /> AI will summarize evidence and explain any recommended action here as reports arrive.</p>}
                    </div>
                </section>
                <section aria-labelledby="recent-activity" className="flex min-h-0 flex-col gap-2">
                    <h3 id="recent-activity" className="shrink-0 text-sm font-extrabold">Recent Activity</h3>
                    <div role="region" aria-label="Activity entries" tabIndex={0} className="panel min-h-0 divide-y divide-outline overflow-y-auto overscroll-contain px-3">
                        {!activity.length && <p className="flex items-center gap-2 py-3 text-[13px] text-slate-600"><Clock3 className="size-4 text-slate-500" /> No activity yet.</p>}
                        {activity.map(({ item, timestamp, label }) => (
                            <div key={item.id} className="flex gap-2.5 py-2.5">
                                <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-blue-50 text-blue-700"><Activity className="size-3.5" /></span>
                                <div className="min-w-0 text-xs leading-relaxed">
                                    <p className="font-semibold text-slate-800">{incidentTitle(item.id, item.category)}</p>
                                    <p className="text-slate-600">{timeLabel(timestamp)} · {label}</p>
                                </div>
                            </div>
                        ))}
                    </div>
                </section>
            </div>
            <div className="shrink-0 border-t border-outline bg-white/70 px-4 py-2.5"><CommanderControls /></div>
        </>
    );
}
