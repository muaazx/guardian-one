"use client";

import dynamic from "next/dynamic";
import { ArrowRight, BellRing, Globe2, PanelsTopLeft, Play, Radio, ScanLine, Sparkles } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { BrandMark } from "@/components/BrandMark";
import { CommanderControls } from "@/components/CommanderControls";
import { ReasoningLog } from "@/components/ReasoningLog";
import { SignalFeed } from "@/components/SignalFeed";
import { SosQrButton } from "@/components/SosQrButton";
import { WorkspaceHeader } from "@/components/WorkspaceHeader";
import { isActiveAlert } from "@/lib/humanize";
import { incidentTitle, priorityLabels } from "@/lib/incident-display";
import { useSimulationStore } from "@/lib/store";
import { cn } from "@/lib/utils";

const TacticalMap = dynamic(() => import("@/components/TacticalMap").then(module => module.TacticalMap), {
    ssr: false,
    loading: () => <div className="sector-canvas absolute inset-0 bg-[#101e2b]" />,
});

type Screen = "intro" | "hud" | "cinema";
type MobilePanel = "feed" | "assistant" | null;

export default function CommandDashboard() {
    const incidents = useSimulationStore(state => state.incidents);
    const incoming = useSimulationStore(state => state.incomingAlert);
    const voiceReply = useSimulationStore(state => state.voiceReply);
    const complete = useSimulationStore(state => state.isMissionComplete);
    const [screen, setScreen] = useState<Screen>(() => useSimulationStore.getState().isPlaying ? "hud" : "intro");
    const [feed, setFeed] = useState(true);
    const [assistant, setAssistant] = useState(true);
    const [mobilePanel, setMobilePanel] = useState<MobilePanel>(null);
    const [tools, setTools] = useState<HTMLDivElement | null>(null);
    const [banner, setBanner] = useState<typeof incoming>(null);
    const stage = useRef<HTMLElement>(null);
    const topBar = useRef<HTMLDivElement>(null);
    const bottomBar = useRef<HTMLDivElement>(null);
    const seen = useRef(incoming);
    const lastReply = useRef(voiceReply);
    const bannerTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

    const intro = screen === "intro";
    const hud = screen === "hud";
    const count = incidents.filter(isActiveAlert).length;
    const alert = banner && incidents.find(incident => incident.id === banner.id);
    const priority = alert?.priority && priorityLabels[alert.priority];

    useEffect(() => {
        if (incoming === seen.current) return;
        seen.current = incoming;
        clearTimeout(bannerTimer.current);
        setBanner(incoming);
        if (!incoming) return;
        if (incoming.source === "sos") setScreen(previous => previous === "intro" ? "hud" : previous);
        bannerTimer.current = setTimeout(() => setBanner(null), 4500);
    }, [incoming]);

    useEffect(() => () => clearTimeout(bannerTimer.current), []);

    useEffect(() => {
        if (voiceReply && voiceReply !== lastReply.current) {
            setAssistant(true);
            setMobilePanel("assistant");
        }
        lastReply.current = voiceReply;
    }, [voiceReply]);

    useEffect(() => {
        if (!hud || !stage.current || !topBar.current || !bottomBar.current) return;
        const root = stage.current;
        const header = topBar.current;
        const dock = bottomBar.current;
        function measure() {
            const viewport = root.getBoundingClientRect();
            root.style.setProperty("--hud-top", Math.ceil(header.getBoundingClientRect().bottom - viewport.top + 10) + "px");
            root.style.setProperty("--hud-bottom", Math.ceil(viewport.bottom - dock.getBoundingClientRect().top + 10) + "px");
        }
        const observer = new ResizeObserver(measure);
        for (const element of [root, header, dock]) observer.observe(element);
        measure();
        return () => observer.disconnect();
    }, [hud]);

    const enterFromMap = useCallback(() => setScreen(previous => previous === "intro" ? "hud" : previous), []);

    function launch() {
        setScreen("hud");
        useSimulationStore.getState().setIsPlaying(true);
    }

    function returnToIntro() {
        const store = useSimulationStore.getState();
        store.pauseSimulation();
        store.showGlobalMap();
        clearTimeout(bannerTimer.current);
        setBanner(null);
        setMobilePanel(null);
        setScreen("intro");
    }

    function togglePanel(panel: Exclude<MobilePanel, null>) {
        if (window.matchMedia("(min-width: 64rem)").matches) {
            if (panel === "feed") setFeed(previous => !previous);
            else setAssistant(previous => !previous);
        } else setMobilePanel(previous => previous === panel ? null : panel);
    }

    return (
        <main ref={stage} id="command-dashboard" aria-label="Command Center" className="relative isolate h-dvh w-full overflow-hidden bg-[#101e2b] lg:h-screen">
            <section id="incident-map" aria-label="Incident map" className="absolute inset-0">
                <TacticalMap intro={intro} hud={hud} dock={tools} onMapSelect={enterFromMap} />
            </section>

            <div ref={topBar} className="pointer-events-none absolute inset-x-0 top-0 z-30">
                <WorkspaceHeader current="command" visible={hud} onIntro={returnToIntro} />
            </div>

            <section aria-label="Orbital intro" inert={!intro} data-visible={intro} className="intro-overlay pointer-events-none absolute inset-0 z-20 flex items-end px-3 pb-5 sm:px-6 sm:pb-8 lg:px-9 lg:pb-10">
                <div className="launch-card w-full max-w-md rounded-3xl border border-white/20 p-5 text-slate-50 sm:p-7">
                    <div className="flex items-center justify-between gap-2">
                        <BrandMark large />
                        <span className="pill border border-teal-200/30 bg-teal-300/10 text-teal-50"><Radio className="size-4" /> {count} active {count === 1 ? "alert" : "alerts"}</span>
                    </div>
                    <h1 className="mt-4 text-4xl font-extrabold tracking-tight sm:text-5xl">Guardian One</h1>
                    <p className="mt-2 text-sm text-slate-300">Emergency response command center</p>
                    <div className="mt-5 flex flex-wrap gap-2">
                        <button type="button" className="ui-button min-h-11 w-full border-teal-200 bg-teal-200 text-slate-950 hover:bg-teal-100" onClick={launch} disabled={complete}>
                            <Play className="size-4" /> Launch Live Simulation
                        </button>
                        <button type="button" className="ui-button min-h-10 flex-1 whitespace-nowrap border-white/20 bg-white/10 text-white hover:bg-white/20" onClick={() => setScreen("hud")}>
                            Enter Command Center <ArrowRight className="size-4" />
                        </button>
                        <SosQrButton label="Open Live SOS QR" className="ui-button min-h-10 flex-1 whitespace-nowrap border-white/20 bg-white/10 text-white hover:bg-white/20" />
                    </div>
                </div>
            </section>

            {hud && (
                <>
                    <div className={cn("pointer-events-none absolute inset-x-2 top-[var(--hud-top)] bottom-[var(--hud-bottom)] z-20 lg:right-auto lg:left-4",
                        mobilePanel === "feed" ? "flex" : "hidden", feed ? "lg:flex" : "lg:hidden")}>
                        <aside id="hud-feed" aria-label="Emergency Feed" className="hud-glass hud-panel hud-panel-left pointer-events-auto flex min-h-0 w-full flex-col overflow-hidden rounded-2xl border lg:w-[clamp(14rem,21vw,20rem)]">
                            <SignalFeed onCollapse={() => togglePanel("feed")} />
                        </aside>
                    </div>
                    <div className={cn("pointer-events-none absolute inset-x-2 top-[var(--hud-top)] bottom-[var(--hud-bottom)] z-20 lg:right-4 lg:left-auto",
                        mobilePanel === "assistant" ? "flex" : "hidden", assistant ? "lg:flex" : "lg:hidden")}>
                        <aside id="hud-assistant" aria-label="AI Assistant" className="hud-glass hud-panel hud-panel-right pointer-events-auto flex min-h-0 w-full flex-col overflow-hidden rounded-2xl border lg:w-[clamp(14rem,22vw,21rem)]">
                            <ReasoningLog onCollapse={() => togglePanel("assistant")} />
                        </aside>
                    </div>
                    <div ref={bottomBar} className="pointer-events-none absolute inset-x-2 bottom-2 z-30 flex justify-center sm:bottom-4">
                        <nav aria-label="Command controls" className="hud-glass hud-dock pointer-events-auto relative flex max-w-full flex-wrap items-center justify-center gap-1.5 rounded-2xl border p-1.5 sm:p-2">
                            <button type="button" className="ui-button hud-item" aria-label="Toggle Emergency Feed" aria-controls="hud-feed" onClick={() => togglePanel("feed")}>
                                <Radio className="size-4" /> Feed
                            </button>
                            <button type="button" className="ui-button hud-item" aria-label="Toggle AI Assistant" aria-controls="hud-assistant" onClick={() => togglePanel("assistant")}>
                                <Sparkles className="size-4" /> Assistant
                            </button>
                            <div ref={setTools} className="contents" />
                            <span className="pill hidden bg-teal-50 text-teal-900 sm:inline-flex"><Radio className="size-3.5" /> {count} active {count === 1 ? "alert" : "alerts"}</span>
                            <CommanderControls />
                            <button type="button" className="ui-button hud-item" onClick={() => { setMobilePanel(null); setScreen("cinema"); }}>
                                <ScanLine className="size-4" /> Hide HUD
                            </button>
                        </nav>
                    </div>
                </>
            )}

            {screen === "cinema" && (
                <div className="pointer-events-none absolute inset-x-0 bottom-4 z-30 flex justify-center gap-2">
                    <button type="button" className="ui-button pointer-events-auto shadow-lg" onClick={() => setScreen("hud")}>
                        <PanelsTopLeft className="size-4" /> Show HUD
                    </button>
                    <button type="button" className="ui-button pointer-events-auto shadow-lg" onClick={returnToIntro}>
                        <Globe2 className="size-4" /> Orbital Intro
                    </button>
                </div>
            )}

            {alert && !intro && (
                <div className="pointer-events-none absolute inset-x-2 z-10 flex justify-center" style={{ top: hud ? "calc(var(--hud-top) + 2.65rem)" : "1rem" }}>
                    <div key={banner?.id} className="hud-glass alert-banner flex max-w-[min(24rem,92vw)] items-center gap-2 rounded-xl border px-3 py-2 shadow-lg" role="status">
                        <BellRing className="size-4 shrink-0 text-brand" />
                        <span className="min-w-0 text-xs"><strong>{banner?.source === "sos" ? "Live SOS" : "New simulation alert"}</strong><span className="block truncate text-slate-700">{incidentTitle(alert.id, alert.category)}</span></span>
                        {priority && <span className={cn("pill", priority.tone)}>{priority.label}</span>}
                    </div>
                </div>
            )}
        </main>
    );
}
