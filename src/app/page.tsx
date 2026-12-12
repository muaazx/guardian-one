"use client";

import dynamic from "next/dynamic";
import { ArrowRight, BellRing, Globe2, PanelsTopLeft, Play, Radio, ScanLine, ShieldCheck, Sparkles } from "lucide-react";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { BrandMark } from "@/components/BrandMark";
import { CommanderControls } from "@/components/CommanderControls";
import { MissionStatusStrip } from "@/components/MissionStatusStrip";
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
type Incoming = ReturnType<typeof useSimulationStore.getState>["incomingAlert"];

function subscribeDesktop(notify: () => void) {
    const query = window.matchMedia("(min-width: 64rem)");
    query.addEventListener("change", notify);
    return () => query.removeEventListener("change", notify);
}

function ActiveCount() {
    const count = useSimulationStore(state => state.incidents.filter(isActiveAlert).length);
    return <span className="tactical-chip"><Radio className="size-3.5" /> {count} active {count === 1 ? "alert" : "alerts"}</span>;
}

function IncomingAlert() {
    const incoming = useSimulationStore(state => state.incomingAlert);
    const [banner, setBanner] = useState<Incoming>(null);
    const incident = useSimulationStore(state => state.incidents.find(item => item.id === banner?.id));
    const priority = incident?.priority && priorityLabels[incident.priority];

    useEffect(() => {
        const remaining = (incoming?.receivedAt ?? 0) + 4500 - Date.now();
        setBanner(remaining > 0 ? incoming : null);
        if (!incoming || remaining <= 0) return;
        const timer = setTimeout(() => setBanner(null), remaining);
        return () => clearTimeout(timer);
    }, [incoming]);

    if (!banner || !incident) return null;
    return (
        <div key={banner.id} className="hud-surface alert-banner flex w-max max-w-full items-center gap-2 rounded-xl border px-3 py-2" role="status">
            <BellRing className="size-4 shrink-0 text-emerald-300" />
            <span className="min-w-0 text-xs"><strong>{banner.source === "sos" ? "Live SOS" : "New simulation alert"}</strong>
                <span className="block truncate text-slate-300">{incidentTitle(incident.id, incident.category)}</span>
            </span>
            {priority && <span className={cn("pill", priority.tone)}>{priority.label}</span>}
        </div>
    );
}

function OrbitalIntro({ visible, mapStatus, onLaunch, onEnter }: { visible: boolean; mapStatus: string; onLaunch: () => void; onEnter: () => void }) {
    const complete = useSimulationStore(state => state.isMissionComplete);
    return (
        <section aria-label="Orbital intro" inert={!visible} data-visible={visible}
            className="intro-overlay pointer-events-none absolute inset-0 z-20 flex items-end px-3 pb-5 sm:px-7 sm:pb-8 lg:px-11 lg:pb-10">
            <div aria-hidden="true" className="orbital-frame absolute inset-3 sm:inset-5" />
            <div className="orbital-readiness absolute top-5 left-5 flex flex-wrap gap-1.5 sm:top-8 sm:left-8">
                <span className="tactical-chip"><ShieldCheck className="size-3.5" /> Operator signed in</span>
                <span className="tactical-chip"><span className="mission-dot" aria-hidden="true" />{mapStatus}</span>
            </div>
            <div className="launch-card relative w-full max-w-[29rem] rounded-2xl border p-4 text-slate-50 sm:p-6">
                <div className="flex items-center justify-between gap-2">
                    <BrandMark large />
                    <ActiveCount />
                </div>
                <p className="mt-3 text-[11px] font-semibold tracking-[0.22em] text-teal-200 uppercase">Emergency response</p>
                <h1 className="mt-1 text-[clamp(2.3rem,5vw,4.4rem)] leading-[0.98] font-extrabold tracking-[-0.065em]">Guardian One</h1>
                <div className="mt-4 flex flex-wrap gap-2">
                    <button type="button" className="ui-button ui-primary min-h-11 w-full" onClick={onLaunch} disabled={complete}>
                        <Play className="size-4" /> Launch Live Simulation
                    </button>
                    <button type="button" className="ui-button min-h-10 flex-1 whitespace-nowrap" onClick={onEnter}>
                        Enter Command Center <ArrowRight className="size-4" />
                    </button>
                    <SosQrButton label="Open Live SOS QR" className="ui-button min-h-10 flex-1 whitespace-nowrap" />
                </div>
            </div>
        </section>
    );
}

export default function CommandDashboard() {
    const desktop = useSyncExternalStore(subscribeDesktop, () => window.matchMedia("(min-width: 64rem)").matches, () => true);
    const [screen, setScreen] = useState<Screen>(() => useSimulationStore.getState().isPlaying ? "hud" : "intro");
    const [feed, setFeed] = useState(true);
    const [assistant, setAssistant] = useState(true);
    const [mobilePanel, setMobilePanel] = useState<MobilePanel>(null);
    const [tools, setTools] = useState<HTMLDivElement | null>(null);
    const [mapStatus, setMapStatus] = useState("Connecting to map");
    const stage = useRef<HTMLElement>(null);
    const topBar = useRef<HTMLDivElement>(null);
    const bottomBar = useRef<HTMLDivElement>(null);
    const mission = useRef<HTMLDivElement>(null);
    const intro = screen === "intro";
    const hud = screen === "hud";
    const feedOpen = desktop ? feed : mobilePanel === "feed";
    const assistantOpen = desktop ? assistant : mobilePanel === "assistant";

    useEffect(() => useSimulationStore.subscribe((state, previous) => {
        if (state.incomingAlert !== previous.incomingAlert && state.incomingAlert?.source === "sos") {
            setScreen(current => current === "intro" ? "hud" : current);
        }
        if (state.voiceReply && state.voiceReply !== previous.voiceReply) {
            setAssistant(true);
            setMobilePanel("assistant");
        }
    }), []);

    useEffect(() => {
        if (!hud || !stage.current || !topBar.current || !bottomBar.current || !mission.current) return;
        const root = stage.current;
        const header = topBar.current;
        const dock = bottomBar.current;
        const status = mission.current;
        function measure() {
            const viewport = root.getBoundingClientRect();
            root.style.setProperty("--hud-top", Math.ceil(header.getBoundingClientRect().bottom - viewport.top + 10) + "px");
            root.style.setProperty("--hud-bottom", Math.ceil(viewport.bottom - dock.getBoundingClientRect().top + 10) + "px");
            root.style.setProperty("--mission-height", status.offsetHeight + "px");
        }
        const observer = new ResizeObserver(measure);
        for (const element of [root, header, dock, status]) observer.observe(element);
        measure();
        return () => observer.disconnect();
    }, [hud]);

    const enterFromMap = useCallback(() => setScreen(previous => previous === "intro" ? "hud" : previous), []);
    const enter = useCallback(() => setScreen("hud"), []);
    const launch = useCallback(() => {
        setScreen("hud");
        useSimulationStore.getState().setIsPlaying(true);
    }, []);
    const returnToIntro = useCallback(() => {
        const store = useSimulationStore.getState();
        store.pauseSimulation();
        store.showGlobalMap();
        setMobilePanel(null);
        setScreen("intro");
    }, []);

    const toggleFeed = useCallback(() => {
        if (desktop) setFeed(previous => !previous);
        else setMobilePanel(previous => previous === "feed" ? null : "feed");
    }, [desktop]);
    const toggleAssistant = useCallback(() => {
        if (desktop) setAssistant(previous => !previous);
        else setMobilePanel(previous => previous === "assistant" ? null : "assistant");
    }, [desktop]);

    return (
        <main ref={stage} id="command-dashboard" aria-label="Command Center" className="relative isolate h-dvh w-full overflow-hidden bg-[#080f16] text-slate-100 lg:h-screen">
            <section id="incident-map" aria-label="Incident map" className="absolute inset-0">
                <TacticalMap intro={intro} hud={hud} dock={tools} onMapSelect={enterFromMap} onMapStatus={setMapStatus} />
            </section>

            <div ref={topBar} className="pointer-events-none absolute inset-x-0 top-0 z-30">
                <WorkspaceHeader current="command" visible={hud} onIntro={returnToIntro} />
            </div>

            <OrbitalIntro visible={intro} mapStatus={mapStatus} onLaunch={launch} onEnter={enter} />

            {hud && (
                <>
                    <div className="mission-position pointer-events-none absolute inset-x-2 z-20 flex flex-col items-center gap-1.5 lg:inset-x-[24%]">
                        <div ref={mission} className="w-full max-w-[27rem]"><MissionStatusStrip /></div>
                        <div className="hidden max-w-full lg:block"><IncomingAlert /></div>
                    </div>
                    <div className="tactical-panel-position pointer-events-none absolute inset-x-2 bottom-[var(--hud-bottom)] z-20 flex lg:right-auto lg:left-4">
                        <aside id="hud-feed" aria-label="Emergency Feed" inert={!feedOpen} data-open={feedOpen}
                            className="hud-surface hud-panel hud-panel-left pointer-events-auto flex min-h-0 w-full flex-col overflow-hidden rounded-xl border lg:w-[clamp(14rem,21vw,20rem)]">
                            <SignalFeed onCollapse={toggleFeed} />
                        </aside>
                    </div>
                    <div className="tactical-panel-position pointer-events-none absolute inset-x-2 bottom-[var(--hud-bottom)] z-20 flex lg:right-4 lg:left-auto">
                        <aside id="hud-assistant" aria-label="AI Assistant" inert={!assistantOpen} data-open={assistantOpen}
                            className="hud-surface hud-panel hud-panel-right pointer-events-auto flex min-h-0 w-full flex-col overflow-hidden rounded-xl border lg:w-[clamp(14rem,22vw,21rem)]">
                            <ReasoningLog onCollapse={toggleAssistant} />
                        </aside>
                    </div>
                    <div ref={bottomBar} className="pointer-events-none absolute inset-x-2 bottom-2 z-30 flex justify-center sm:bottom-4">
                        <nav aria-label="Command controls" className="hud-surface hud-dock pointer-events-auto relative flex max-w-full flex-wrap items-center justify-center gap-1.5 rounded-xl border p-1.5 sm:p-2">
                            <button type="button" className="ui-button hud-item" aria-label="Toggle Emergency Feed" aria-controls="hud-feed" aria-expanded={feedOpen} onClick={toggleFeed}>
                                <Radio className="size-4" /> Feed
                            </button>
                            <button type="button" className="ui-button hud-item" aria-label="Toggle AI Assistant" aria-controls="hud-assistant" aria-expanded={assistantOpen} onClick={toggleAssistant}>
                                <Sparkles className="size-4" /> Assistant
                            </button>
                            <div ref={setTools} className="contents" />
                            <div className="hidden sm:block"><ActiveCount /></div>
                            <CommanderControls />
                            <button type="button" className="ui-button hud-item" onClick={() => { setMobilePanel(null); setScreen("cinema"); }}>
                                <ScanLine className="size-4" /> Hide HUD
                            </button>
                        </nav>
                    </div>
                </>
            )}

            {screen === "cinema" && (
                <>
                    <div className="pointer-events-none absolute inset-x-2 top-4 z-10 flex justify-center"><IncomingAlert /></div>
                    <div className="pointer-events-none absolute inset-x-0 bottom-4 z-30 flex justify-center gap-2">
                        <button type="button" className="ui-button pointer-events-auto" onClick={enter}>
                            <PanelsTopLeft className="size-4" /> Show HUD
                        </button>
                        <button type="button" className="ui-button pointer-events-auto" onClick={returnToIntro}>
                            <Globe2 className="size-4" /> Orbital Intro
                        </button>
                    </div>
                </>
            )}
        </main>
    );
}
