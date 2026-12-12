"use client";

import { AudioLines, Check, CircleAlert, Radio, Route, TrendingUp } from "lucide-react";
import { useSimulationStore } from "@/lib/store";
import { isActiveAlert } from "@/lib/humanize";
import { incidentTitle } from "@/lib/incident-display";
import { missionPhases, responseLabel, reviewDetail, reviewLabel } from "@/lib/mission-progress";

const steps = [
    { label: "Signal", icon: Radio },
    { label: "Review", icon: AudioLines },
    { label: "Outlook", icon: TrendingUp },
    { label: "Response", icon: Route },
];

export function MissionStatusStrip() {
    const progress = useSimulationStore(state => state.missionProgress);
    const incident = useSimulationStore(state => state.incidents.find(item => item.id === state.missionProgress?.id));
    const isPlaying = useSimulationStore(state => state.isPlaying);
    const complete = useSimulationStore(state => state.isMissionComplete);
    const waiting = useSimulationStore(state => state.incidents.filter(item => item.status === "PENDING" && isActiveAlert(item)).length);
    const dispatching = useSimulationStore(state => state.pendingDispatchCount > 0);
    const phase = progress?.phase;
    const step = phase ? missionPhases.indexOf(phase) : -1;
    const paused = !isPlaying && phase !== "response";
    const heading = complete ? "Simulation complete"
        : !incident ? (isPlaying ? "Listening for the first report" : "Ready to start")
        : paused ? "Simulation paused"
        : phase === "signal" ? "Incoming signal"
        : phase === "review" ? reviewLabel(incident.type)
        : phase === "outlook" ? "Calculating 15-minute outlook"
        : responseLabel(incident, dispatching);
    const pendingApproval = phase === "response" && incident?.auth_status === "PENDING";
    const detail = complete ? "Open the report to review the exercise."
        : !incident ? (isPlaying ? "New reports will appear here as they arrive." : "Start a simulation or follow an incoming SOS.")
        : paused ? "Resume to continue reviewing reports."
        : phase === "signal" ? "Report received and queued for review."
        : phase === "review" ? reviewDetail(incident.type)
        : phase === "outlook" ? "Combining the incident details with available field conditions."
        : pendingApproval ? "Command can approve or decline the proposed dispatch."
        : incident.analysis_mode === "RATE_LIMITED_FALLBACK" ? "A quick safety estimate is ready for a closer look."
        : incident.cascade_risk_15m ? "The outlook and next steps are available in the AI Assistant." : "See the AI Assistant for the latest assessment.";
    const active = !paused && !complete && (isPlaying || pendingApproval || dispatching);

    return (
        <section aria-label="Live mission status" className="hud-surface mission-strip w-full rounded-xl border p-2.5">
            <div role="status" aria-live="polite" aria-atomic="true">
                <div className="flex items-start justify-between gap-1.5">
                    <div className="min-w-0">
                        <h2 className="flex items-center gap-2 text-xs font-extrabold leading-tight text-slate-100 sm:text-sm">
                            {pendingApproval ? <CircleAlert className="size-4 shrink-0 text-amber-300" /> :
                                <span aria-hidden="true" className={active ? "mission-dot mission-pulse" : "mission-dot"} />}
                            {heading}
                        </h2>
                        {incident && <p className="mt-0.5 truncate text-xs text-slate-300">{incidentTitle(incident.id, incident.category)}</p>}
                    </div>
                    {waiting > 0 && <span className="shrink-0 rounded bg-slate-800 px-1.5 py-0.5 text-[11px] text-slate-200">{waiting} waiting</span>}
                </div>
                <p className="mt-1 hidden text-xs leading-relaxed text-slate-300 lg:block">{detail}</p>
            </div>

            <ol aria-label="Mission stages" className="mt-2 hidden grid-cols-4 gap-1 lg:grid">
                {steps.map(({ label, icon: Icon }, index) => (
                    <li key={label} aria-current={step === index ? "step" : undefined}
                        data-step={index < step ? "complete" : index === step ? pendingApproval ? "approval" : "current" : "upcoming"}
                        className="mission-step flex min-w-0 items-center gap-1 whitespace-nowrap rounded-md border px-1.5 py-1 text-[10px] font-semibold">
                        {index < step ? <Check className="size-3 shrink-0" aria-label="Complete" /> : <Icon className="size-3 shrink-0" aria-hidden="true" />}
                        {label}
                    </li>
                ))}
            </ol>
        </section>
    );
}
