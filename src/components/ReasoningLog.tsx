"use client";

import { memo } from "react";
import { Activity, CheckCircle2, CircleHelp, Clock3, PanelRightClose, Sparkles } from "lucide-react";
import { IncidentConditions } from "./IncidentConditions";
import { VoiceReplyCard } from "./VoiceReplyCard";
import { useSimulationStore } from "@/lib/store";
import { humanize, incidentActivity, isActiveAlert, isCommandRecord, nextStep, quickEstimate, waitingApproval } from "@/lib/humanize";
import { incidentTitle, signalSummary, timeLabel, verificationLabel } from "@/lib/incident-display";
import { reviewDetail, reviewLabel } from "@/lib/mission-progress";
import { cn } from "@/lib/utils";

export const ReasoningLog = memo(function ReasoningLog({ onCollapse }: { onCollapse: () => void }) {
    const incidents = useSimulationStore(state => state.incidents);
    const spotlight = useSimulationStore(state => state.spotlightId);
    const focused = useSimulationStore(state => state.focusedIncidentId);
    const progress = useSimulationStore(state => state.missionProgress);
    const commands = useSimulationStore(state => state.commandActivity);
    const busy = useSimulationStore(state => state.isVoiceProcessing);

    const active = incidents.filter(isActiveAlert);
    const incident = active.find(item => item.id === focused) ?? active.find(item => item.id === spotlight);
    const reviewing = incident?.status === "ANALYZING" || incident?.status === "PENDING";
    const checkingOutlook = !!incident && reviewing && progress?.id === incident.id && progress.phase === "outlook";
    const verification = verificationLabel(incident?.verification_status);
    const snippets = incident?.display_reasoning?.map(line => humanize(line)).filter(line => line && line !== quickEstimate) ?? [];
    const summary = incident && (reviewing ? [
        checkingOutlook ? "Bringing together the report and available field conditions for the 15-minute outlook."
            : incident.status === "PENDING" ? "This report is waiting for its turn." : reviewDetail(incident.type),
    ] : snippets.length ? [...new Set(snippets)].slice(0, 3) : [incident.analysis_mode === "RATE_LIMITED_FALLBACK"
        ? "The original report is available in the Emergency Feed." : signalSummary(incident)]);
    const activity = [
        ...incidents.filter(item => !isCommandRecord(item)).map(item => ({
            id: item.id, timestamp: item.backup_requested_at || item.acknowledged_at || item.timestamp,
            label: incidentActivity(item) + " · " + incidentTitle(item.id, item.category),
        })),
        ...commands.map(command => ({ ...command, label: command.source + " · " + command.label })),
    ].sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp)).slice(0, 8);

    return (
        <>
            <div className="flex shrink-0 flex-wrap items-center justify-between gap-1.5 border-b border-outline bg-white/70 px-3 py-2.5">
                <h2 className="flex items-center gap-2 text-base font-extrabold tracking-tight"><Sparkles className="size-[18px] text-brand" /> AI Assistant</h2>
                <div className="flex items-center gap-1.5">{incident && (reviewing ? <span className="pill bg-blue-50 text-blue-800">{checkingOutlook ? "Outlook" : "Reviewing"}</span> :
                    <span title={verification.description} className={cn("pill", verification.tone)}>{incident.verification_status === "VERIFIED" && <CheckCircle2 className="size-3.5" />}{verification.label}</span>)}
                    <button type="button" onClick={onCollapse} className="ui-button min-h-7 px-2 py-1" aria-label="Collapse AI Assistant"><PanelRightClose className="size-4" /></button>
                </div>
            </div>
            <div className="grid min-h-0 flex-1 grid-rows-[minmax(0,1.4fr)_minmax(0,0.8fr)] gap-3 overflow-hidden px-4 py-3">
                <section aria-labelledby="ai-why" className="flex min-h-0 flex-col gap-2">
                    <h3 id="ai-why" className="shrink-0 text-sm font-extrabold">Why AI Flagged This</h3>
                    <div role="region" aria-label="Assessment details" tabIndex={0} className="panel min-h-0 overflow-y-auto overscroll-contain p-3 wrap-anywhere">
                        <VoiceReplyCard />
                        {busy && <p role="status" className="mb-2 text-xs text-slate-600">Checking your command…</p>}
                        {incident && summary ? (
                            <div className="space-y-3">
                                <div className="brief-transition space-y-1.5" key={incident.id + (checkingOutlook ? "outlook" : incident.status)} aria-live="polite">
                                    <h4 className="text-sm font-extrabold">{incidentTitle(incident.id, incident.category)}</h4>
                                    {reviewing && <p className="flex items-center gap-1.5 text-xs font-semibold text-teal-200"><span className="mission-dot mission-pulse" aria-hidden="true" />{checkingOutlook ? "Calculating outlook" : incident.status === "PENDING" ? "In queue" : reviewLabel(incident.type)}</p>}
                                    {incident.analysis_mode === "RATE_LIMITED_FALLBACK" && <p className="text-xs font-semibold text-amber-900">{quickEstimate}</p>}
                                    <ul className="list-disc space-y-1 ps-4 text-[13px] leading-relaxed text-slate-700">
                                        {summary.map(item => <li key={item}>{item}</li>)}
                                    </ul>
                                </div>
                                <div className={cn("rounded-lg border p-2.5 text-xs", incident.auth_status === "PENDING" ? "border-amber-200 bg-amber-50 text-amber-950" : "border-teal-100 bg-teal-50 text-teal-950")}>
                                    <h4 className="font-bold">{incident.auth_status === "PENDING" ? waitingApproval : "Suggested next step"}</h4>
                                    <p className="mt-1 leading-relaxed">{nextStep(incident)}</p>
                                </div>
                                <IncidentConditions incident={incident} />
                            </div>
                        ) : <div className="flex items-start gap-2 text-[13px] leading-relaxed text-slate-600">
                            <CircleHelp className="mt-0.5 size-4 shrink-0 text-slate-500" />
                            <div><p className="font-semibold text-slate-900">Choose a report to get started</p><p className="mt-1">Select an alert in the Emergency Feed, start a simulation, or scan Live SOS QR to send a report from your phone.</p></div>
                        </div>}
                    </div>
                </section>
                <section aria-labelledby="recent-activity" className="flex min-h-0 flex-col gap-2">
                    <h3 id="recent-activity" className="shrink-0 text-sm font-extrabold">Recent Activity</h3>
                    <div role="region" aria-label="Activity entries" tabIndex={0} className="panel min-h-0 divide-y divide-outline overflow-y-auto overscroll-contain px-3">
                        {!activity.length && <p className="flex items-start gap-2 py-3 text-[13px] text-slate-600"><Clock3 className="mt-0.5 size-4 shrink-0 text-slate-500" /> Report and command updates will appear here.</p>}
                        {activity.map(({ id, timestamp, label }) => (
                            <div key={id} className="flex gap-2.5 py-2.5">
                                <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-blue-50 text-blue-700"><Activity className="size-3.5" /></span>
                                <div className="min-w-0 text-xs leading-relaxed">
                                    <p className="font-semibold text-slate-800">{label}</p>
                                    <time dateTime={timestamp} className="text-slate-600">{timeLabel(timestamp)}</time>
                                </div>
                            </div>
                        ))}
                    </div>
                </section>
            </div>
        </>
    );
});
