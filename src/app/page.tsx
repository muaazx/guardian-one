"use client";

import dynamic from "next/dynamic";
import { ReasoningLog } from "@/components/ReasoningLog";
import { SignalFeed } from "@/components/SignalFeed";
import { WorkspaceHeader } from "@/components/WorkspaceHeader";

const TacticalMap = dynamic(() => import("@/components/TacticalMap").then(module => module.TacticalMap), {
    ssr: false,
    loading: () => <div className="grid min-h-[420px] flex-1 place-items-center bg-white text-sm font-medium text-slate-700 lg:min-h-0">Loading map…</div>,
});

export default function CommandDashboard() {
    return (
        <div id="command-dashboard" className="flex min-h-dvh flex-col lg:h-screen lg:min-h-0 lg:overflow-hidden">
            <WorkspaceHeader current="command" />
            <main aria-label="Command Center" className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-[minmax(245px,23%)_minmax(0,1fr)_minmax(255px,24%)] lg:grid-rows-[minmax(0,1fr)] lg:overflow-hidden">
                <aside aria-label="Emergency Feed" className="order-2 flex max-h-[34rem] min-h-0 min-w-0 flex-col border-b border-outline lg:order-1 lg:max-h-none lg:overflow-hidden lg:border-r lg:border-b-0">
                    <SignalFeed />
                </aside>
                <section id="incident-map" aria-label="Incident map" className="order-1 flex min-h-[420px] min-w-0 flex-col lg:order-2 lg:h-full lg:min-h-0 lg:overflow-hidden">
                    <TacticalMap />
                </section>
                <aside aria-label="AI Assistant" className="order-3 flex max-h-[39rem] min-h-0 min-w-0 flex-col lg:max-h-none lg:overflow-hidden lg:border-l lg:border-outline">
                    <ReasoningLog />
                </aside>
            </main>
        </div>
    );
}
