"use client";

import Link from "next/link";
import { FileText, Globe2, Play, Square, Timer } from "lucide-react";
import { memo, useRef, useState } from "react";
import { SosQrButton } from "./SosQrButton";
import { BrandMark } from "./BrandMark";
import { humanize, isCommandRecord } from "@/lib/humanize";
import { MissionReportModal } from "./MissionReportModal";
import { OperatorControls } from "./OperatorControls";
import { useSimulationStore } from "@/lib/store";
import { demoRevision, resetSharedDemo, settleDemoWrites } from "@/lib/demo-sync";
import { requestOperation } from "@/lib/coordinate-request";
import { cn } from "@/lib/utils";
import type { Incident, MissionReport } from "@/lib/types";

const SimulationClock = memo(function SimulationClock() {
    const time = useSimulationStore(state => state.time);
    const playing = useSimulationStore(state => state.isPlaying);
    const minutes = String(Math.floor(time / 60)).padStart(2, "0");
    const seconds = String(time % 60).padStart(2, "0");
    return (
        <span className={cn("pill tabular-nums", playing ? "bg-emerald-50 text-emerald-800" : "bg-slate-100 text-slate-600")} aria-label={`Simulation time ${minutes}:${seconds}`}>
            {playing ? <span className="size-1.5 rounded-full bg-emerald-600" /> : <Timer className="size-3.5" />}
            {playing && <span className="hidden sm:inline">Live</span>} {minutes}:{seconds}
        </span>
    );
});

export const WorkspaceHeader = memo(function WorkspaceHeader({ current, visible = true, onIntro }: {
    current: "command" | "responder"; visible?: boolean; onIntro?: () => void;
}) {
    const started = useSimulationStore(state => state.time > 0);
    const playing = useSimulationStore(state => state.isPlaying);
    const complete = useSimulationStore(state => state.isMissionComplete);
    const canReport = useSimulationStore(state => state.incidents.some(incident => !isCommandRecord(incident) && (incident.status === "TRIAGED" || incident.status === "RESOLVED")));
    const generating = useSimulationStore(state => state.isGeneratingReport);
    const dispatching = useSimulationStore(state => state.pendingDispatchCount > 0);
    const reportSnapshot = useRef<Incident[] | null>(null);
    const notification = useSimulationStore(state => state.notification);
    const [resetting, setResetting] = useState(false);

    function toggleSimulation() {
        const state = useSimulationStore.getState();
        if (state.isPlaying) state.pauseSimulation();
        else {
            state.setReport(null);
            state.setIsPlaying(true);
        }
    }

    async function reset() {
        setResetting(true);
        const state = useSimulationStore.getState();
        try {
            await resetSharedDemo(() => state.setIsPlaying(false));
            state.resetSimulation();
            state.showNotification("Demo reset.", "success");
        } catch {
            state.showNotification("Could not reset the demo. Try again.", "error");
        } finally {
            setResetting(false);
        }
    }

    async function openReport() {
        const state = useSimulationStore.getState();
        if (state.isGeneratingReport) return;
        if (state.report && reportSnapshot.current === state.incidents) {
            state.setIsReportOpen(true);
            return;
        }
        state.setIsGeneratingReport(true);
        try {
            await settleDemoWrites();
            const revision = demoRevision();
            const current = useSimulationStore.getState();
            const report = await requestOperation<MissionReport>("report", { incidents: current.incidents.filter(item => !isCommandRecord(item)) });
            // A reset clears the in-progress flag and removes the report's incident rows.
            const latest = useSimulationStore.getState();
            if (!latest.isGeneratingReport || (!latest.incidents.length && revision !== demoRevision())) return;
            reportSnapshot.current = current.incidents;
            state.setReport(report);
            state.setIsReportOpen(true);
        } catch {
            state.showNotification("Could not generate the report. Try again.", "error");
        } finally {
            state.setIsGeneratingReport(false);
        }
    }

    return (
        <>
            <header hidden={!visible} className={cn("relative z-30 flex min-h-16 shrink-0 flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-outline px-4 py-2.5 sm:px-5", current === "command" && "hud-surface pointer-events-auto mx-2 mt-2 rounded-2xl border px-2.5 py-2 sm:mx-4 sm:mt-3 lg:min-h-14 lg:flex-nowrap lg:gap-x-2 lg:py-0", current === "responder" && "bg-white", !visible && "hidden")}>
                <Link href="/" className="flex shrink-0 items-center gap-2.5 rounded-lg font-heading text-base font-extrabold tracking-tight">
                    <BrandMark /> <span className={current === "command" ? "sr-only sm:not-sr-only" : ""}>Guardian One</span>
                </Link>
                <nav aria-label="Workspace" className="order-last flex w-full items-center gap-0.5 rounded-full bg-slate-100 p-1 sm:order-none sm:w-auto">
                    {([["command", "/", "Command Center"], ["responder", "/responder", "Field Responders"]] as const).map(([view, href, label]) => (
                        <Link key={view} href={href} aria-current={current === view ? "page" : undefined} className={cn(
                            "flex-1 whitespace-nowrap rounded-full px-3 py-1.5 text-center font-heading text-xs font-bold transition-colors sm:flex-none",
                            current === view ? "bg-white text-brand shadow-sm" : "text-slate-600 hover:text-slate-900",
                        )}>{label}</Link>
                    ))}
                </nav>
                <div className={cn("flex flex-wrap items-center justify-end gap-2 sm:gap-2.5", current === "command" && "lg:flex-nowrap lg:gap-1.5")}>
                    {current === "command" && (
                        <>
                            <button type="button" className="ui-button ui-primary" onClick={toggleSimulation} disabled={resetting || complete}>
                                {playing ? <Square className="size-3.5" /> : <Play className="size-3.5" />}
                                {playing ? "Stop" : complete ? "Simulation Complete" : started ? "Resume Simulation" : "Start Simulation"}
                            </button>
                            <button type="button" className="ui-button" disabled={resetting || generating || dispatching || !canReport} onClick={openReport}>
                                <FileText className="size-3.5" /> {generating ? "Preparing Report…" : "View Report"}
                            </button>
                            <SosQrButton />
                            <button type="button" className="ui-button px-2.5" onClick={onIntro}><Globe2 className="size-4" /> <span className="hidden md:inline">Orbital Intro</span><span className="sr-only md:hidden">Orbital Intro</span></button>
                        </>
                    )}
                    <SimulationClock />
                    <OperatorControls onReset={reset} resetting={resetting} />
                </div>
            </header>
            {visible && notification && (
                <div role="status" className={cn("panel fixed right-4 bottom-4 z-40 max-w-[calc(100%-2rem)] px-4 py-3 text-sm font-semibold", current === "command" && "lg:bottom-20", {
                    "text-red-700": notification.type === "error",
                    "text-teal-800": notification.type !== "error",
                })}>{humanize(notification.message, "Please try again.")}</div>
            )}
            {current === "command" && <MissionReportModal />}
        </>
    );
});
