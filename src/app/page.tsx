"use client";

import { SignalFeed } from "@/components/SignalFeed";
import { ReasoningLog } from "@/components/ReasoningLog";

import { useSimulationStore } from "@/lib/store";
import { motion, AnimatePresence } from "framer-motion";
import { AlertCircle, FileText, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";
import dynamic from "next/dynamic";
import { useState } from "react";
import { MissionReportModal } from "@/components/MissionReportModal";
import { PROJECT_TAGLINE } from "@/lib/constants";
import { resetSharedDemo, settleDemoWrites } from "@/lib/demo-sync";
import { OperatorControls } from "@/components/OperatorControls";
import { requestOperation } from "@/lib/coordinate-request";
import type { MissionReport } from "@/lib/types";

const TacticalMap = dynamic(() => import("@/components/TacticalMap").then(mod => mod.TacticalMap), { ssr: false });

// --- Components ---

function DashboardCard({ children, className, title, icon }: { children: React.ReactNode, className?: string, title?: string, icon?: React.ReactNode }) {
  return (
    <div className={`glass-panel relative flex flex-col overflow-hidden rounded-xl border border-zinc-700 ${className}`}>
      {/* Card Header (Optional) */}
      {title && (
        <div className="h-10 border-b border-zinc-700 bg-zinc-800/55 px-4 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2 text-zinc-400">
            {icon}
            <span className="text-[11px] text-zinc-200 font-mono tracking-widest uppercase font-bold">{title}</span>
          </div>
          {/* Decorative dots */}
          <div className="flex gap-1.5">
            <div className="w-1.5 h-1.5 rounded-full bg-red-500/50 animate-[pulse_2s_ease-in-out_infinite]"></div>
            <div className="w-1.5 h-1.5 rounded-full bg-yellow-500/50 animate-[pulse_2s_ease-in-out_infinite_0.5s]"></div>
            <div className="w-1.5 h-1.5 rounded-full bg-emerald-500/50 animate-[pulse_2s_ease-in-out_infinite_1s]"></div>
          </div>
        </div>
      )}
      <div className="flex-1 min-h-0 relative">
        {children}
      </div>
    </div>
  );
}

export default function CommandDashboard() {
  const [isResetting, setIsResetting] = useState(false);
  const {
    time,
    isPlaying,
    setIsPlaying,
    incidents,
    notification,
    showNotification,
    isMissionComplete,
    logs,
    setReport,
    report,
    setIsReportOpen,
    isGeneratingReport,
    setIsGeneratingReport
  } = useSimulationStore();

  const handleGenerateReport = async () => {
    if (isGeneratingReport) return;
    setIsGeneratingReport(true);
    showNotification("Preparing mission report...", "info");

    try {
      await settleDemoWrites();
      const generatedReport = await requestOperation<MissionReport>("report", { incidents, logs });
      if (!useSimulationStore.getState().isMissionComplete) return;
      setReport(generatedReport);
      setIsReportOpen(true);
      showNotification("Report Generated Successfully", "success");
    } catch (e) {
      console.error("[PAGE] Report Generation Error:", e);
      showNotification("Failed to generate report. Check console.", "error");
    } finally {
      setIsGeneratingReport(false);
    }
  };

  const handleResetDemo = async () => {
    setIsResetting(true);
    try {
      await resetSharedDemo(() => setIsPlaying(false));
      useSimulationStore.getState().resetSimulation();
      showNotification("Demo reset.", "success");
    } catch {
      showNotification("Could not reset the shared demo. Try again.", "error");
    } finally {
      setIsResetting(false);
    }
  };

  return (
    <>
      <main className="dashboard-content flex min-h-dvh w-full flex-col bg-[#090d10] font-sans text-zinc-100 selection:bg-emerald-500/30 lg:h-dvh lg:overflow-hidden">
        {/* ... background and header ... */}
        <div className="fixed top-[-20%] left-[-10%] w-[50%] h-[50%] bg-emerald-900/10 blur-[120px] rounded-full pointer-events-none z-0" />
        <div className="fixed bottom-[-20%] right-[-10%] w-[50%] h-[50%] bg-cyan-900/10 blur-[120px] rounded-full pointer-events-none z-0" />

        <header className="z-50 shrink-0 border-b border-zinc-700 bg-[#0c1216]/95 px-4 py-3 backdrop-blur-md md:px-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-4">
            <div className="relative w-10 h-10 flex items-center justify-center">
              <div className="absolute inset-0 bg-gradient-to-tr from-emerald-500/20 to-cyan-500/20 rounded-lg border border-white/10 rotate-45"></div>
              <div className="absolute inset-0 border border-emerald-500/30 rounded-lg scale-75"></div>
              <span className="relative font-black text-lg bg-gradient-to-r from-emerald-400 to-cyan-400 bg-clip-text text-transparent">G1</span>
            </div>
            <div>
              <h1 className="text-xl font-bold tracking-tight text-white flex items-center gap-3">
                GUARDIAN ONE
              </h1>
              <p className="text-xs text-zinc-300 font-mono tracking-wide">{PROJECT_TAGLINE}</p>
            </div>
          </div>

            <OperatorControls current="command" />
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-zinc-800 pt-3 sm:gap-3">

            {/* REPORT GENERATION BUTTON - Only visible when complete */}
            <AnimatePresence>
              {isMissionComplete && (
                <motion.button
                  initial={{ opacity: 0, scale: 0.9 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.9 }}
                  onClick={report ? () => setIsReportOpen(true) : handleGenerateReport}
                  disabled={isGeneratingReport}
                  className={cn(
                    "relative px-6 py-2 rounded-full font-mono text-xs font-bold tracking-widest overflow-hidden border transition-all",
                    report
                      ? "border-emerald-500/30 text-emerald-400 hover:bg-emerald-500/10 shadow-[0_0_20px_rgba(16,185,129,0.2)]"
                      : "border-amber-500/30 text-amber-500 hover:bg-amber-500/10 shadow-[0_0_20px_rgba(245,158,11,0.2)]"
                  )}
                >
                  {isGeneratingReport ? (
                    <span className="flex items-center gap-2">
                      <span className="w-3 h-3 border-2 border-amber-500 border-t-transparent rounded-full animate-spin" />
                      AUDITING...
                    </span>
                  ) : report ? (
                    <span className="flex items-center gap-2">
                      <FileText className="w-4 h-4" />
                      VIEW MISSION REPORT
                    </span>
                  ) : (
                    <span className="flex items-center gap-2 animate-pulse">
                      <span className="w-2 h-2 rounded-full bg-amber-500" />
                      GENERATE MISSION REPORT
                    </span>
                  )}
                </motion.button>
              )}
            </AnimatePresence>

            <button
              disabled={isResetting || isMissionComplete}
              onClick={() => {
                if (isPlaying) {
                  // STOPPING: Reset any ANALYZING incidents back to PENDING so they can resume later
                  const analyzingIncidents = incidents.filter(i => i.status === "ANALYZING");
                  analyzingIncidents.forEach(inc => {
                    useSimulationStore.getState().updateIncident(inc.id, { status: "PENDING" });
                  });
                }
                setIsPlaying(!isPlaying);
              }}
              className={cn(
                "group relative px-6 py-2 rounded-full font-mono text-xs font-bold tracking-widest transition-all duration-500 overflow-hidden border disabled:opacity-60",
                isPlaying ? "border-red-500/30 text-red-400 hover:bg-red-500/10" : "border-emerald-500/30 text-emerald-400 hover:bg-emerald-500/10"
              )}
            >
              <span className="relative z-10 flex items-center gap-2">
                {isPlaying ? (
                  <>
                    <span className="w-2 h-2 rounded-[1px] bg-red-500 animate-[pulse_0.5s_infinite]" />
                    SYSTEM ACTIVE
                  </>
                ) : (
                  <>
                    <span className="w-0 h-0 border-t-[4px] border-t-transparent border-l-[6px] border-l-emerald-500 border-b-[4px] border-b-transparent ml-1" />
                    {isMissionComplete ? "MISSION COMPLETE" : time > 0 ? "RESUME" : "INITIALIZE"}
                  </>
                )}
              </span>
            </button>

            <button
              onClick={handleResetDemo}
              disabled={isResetting}
              className="flex items-center gap-2 rounded-lg border border-red-400/45 px-3 py-2 font-mono text-xs font-bold text-red-200 hover:bg-red-500/10"
              title="Reset Demo"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span className="text-[9px]">{isResetting ? "RESETTING..." : "RESET DEMO"}</span>
            </button>

            <div className="ml-auto flex flex-col items-end">
              <span className="mb-1 font-mono text-[10px] uppercase tracking-widest leading-none text-zinc-300">Mission time</span>
              <span className="font-mono text-2xl text-zinc-200 tabular-nums leading-none">
                T+{String(Math.floor(time / 60)).padStart(2, '0')}:{String(time % 60).padStart(2, '0')}
              </span>
            </div>
          </div>
        </header>

        {/* Main Layout - FIXED height grid, no page scroll */}
        <div className="relative z-10 min-h-0 flex-1 p-3 lg:overflow-hidden xl:p-5">
          <div className="mx-auto grid w-full max-w-[1920px] min-w-0 grid-cols-1 gap-3 lg:h-full lg:grid-cols-[minmax(235px,1fr)_minmax(0,2fr)_minmax(255px,1fr)] xl:gap-4">
            <section className="order-2 flex h-[31rem] min-w-0 flex-col overflow-hidden lg:order-1 lg:h-full lg:min-h-0">
              <DashboardCard title="INCOMING SIGNALS" className="flex-1 min-h-0 overflow-hidden"><SignalFeed className="h-full" /></DashboardCard>
            </section>
            <section className="order-1 flex h-[52dvh] min-h-72 min-w-0 flex-col overflow-hidden lg:order-2 lg:h-full lg:min-h-0">
              <DashboardCard className="min-h-0 flex-1"><TacticalMap className="h-full" /></DashboardCard>
            </section>
            <section className="order-3 flex h-[34rem] min-h-0 min-w-0 flex-col overflow-hidden lg:h-full">
              <DashboardCard title="SYSTEM REASONING" className="flex-1 min-h-0 overflow-hidden"><ReasoningLog className="h-full" /></DashboardCard>
            </section>
          </div>
        </div>

      </main >

      <MissionReportModal />

      {/* Global Toast with AnimatePresence */}
      <AnimatePresence mode="wait">
        {notification && (
          <motion.div
            key={notification.message}
            initial={{ opacity: 0, x: "-50%" }}
            animate={{ opacity: 1, x: "-50%" }}
            exit={{ opacity: 0, x: "-50%" }}
            transition={{ duration: 0.3, ease: "easeInOut" }}
            className={cn(
              "fixed top-20 left-1/2 z-[10000] px-6 py-3 rounded-lg shadow-2xl border flex items-center gap-3 backdrop-blur-xl bg-zinc-900/90",
              notification.type === "error" ? "border-red-500/50 text-red-200" :
                notification.type === "success" ? "border-emerald-500/50 text-emerald-200" :
                  "border-zinc-700 text-zinc-200"
            )}
          >
            <div className={cn(
              "w-1 h-1 rounded-full",
              notification.type === "error" ? "bg-red-500" : "bg-emerald-500"
            )} />
            {notification.type === "error" && <AlertCircle className="w-4 h-4 text-red-500" />}
            <span className="font-mono text-[11px] font-bold uppercase tracking-[0.1em]">
              {notification.message}
            </span>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
