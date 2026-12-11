"use client";

import { useEffect, useState } from "react";
import { Check, ExternalLink, MapPin, Radio, ShieldCheck } from "lucide-react";
import { rescueStages, type CitizenStatus, type RescueStage, type TrackingAccess } from "@/lib/sos-tracking";
import { cn } from "@/lib/utils";

const steps = ["Received", "Review", "Dispatched", "En route"];
const messages: Record<RescueStage, string> = {
    RECEIVED: "Report received",
    TRIAGED: "Report reviewed",
    AWAITING_APPROVAL: "Awaiting operator approval",
    DISPATCHED: "Team dispatched",
    EN_ROUTE: "Team en route",
    RESOLVED: "Report closed",
};

export function LiveRescueTracker({ access, initial, onReset }: { access: TrackingAccess; initial?: CitizenStatus; onReset: () => void }) {
    const [status, setStatus] = useState(initial);
    const [connection, setConnection] = useState("");
    const { incidentId, trackingToken } = access;

    useEffect(() => {
        let active = true;
        let timer: ReturnType<typeof setTimeout> | undefined;
        const unmounted = new AbortController();

        async function poll() {
            try {
                const response = await fetch("/api/sos/status?" + new URLSearchParams({ id: incidentId }), {
                    headers: { Authorization: "Bearer " + trackingToken },
                    cache: "no-store",
                    signal: AbortSignal.any([unmounted.signal, AbortSignal.timeout(5500)]),
                });
                if (!active) return;
                if (response.status === 401 || response.status === 404) {
                    setConnection("Tracking for this report has ended.");
                    return;
                }
                if (!response.ok) throw new Error("Status unavailable");
                const update: CitizenStatus = await response.json();
                if (!active) return;
                setStatus(update);
                setConnection("");
                if (update.stage === "RESOLVED") return;
            } catch {
                if (active) setConnection("Reconnecting. Showing the last confirmed update.");
            }
            if (active) timer = setTimeout(() => void poll(), 3000);
        }
        void poll();
        return () => { active = false; unmounted.abort(); clearTimeout(timer); };
    }, [incidentId, trackingToken]);

    const index = status ? rescueStages.indexOf(status.stage) : 0;
    const progress = status?.closedWithoutDispatch ? 1 : [0, 1, 1, 2, 3, 3][index];
    const subtitles = status?.survivalSteps.native.some((step, i) => step !== status.survivalSteps.english[i]);

    return (
        <>
            <header>
                <div className="mb-2 flex items-center gap-1.5 text-sm font-bold text-teal-800"><Radio className="size-4" /> SOS status</div>
                <h1 className="text-3xl font-extrabold tracking-tight">Live Rescue Tracker</h1>
                {status && <p className="mt-1 text-sm text-slate-600">Reference <span className="font-semibold">{status.reference}</span></p>}
            </header>
            <section className="panel space-y-4 p-4 sm:p-5" aria-label="Rescue progress">
                <div aria-live="polite">
                    <h2 className="font-bold">{status ? messages[status.stage] : "Loading report status…"}</h2>
                    {status?.closedWithoutDispatch && <p className="text-sm text-slate-700">No team was dispatched through Guardian One.</p>}
                    {status?.assignedUnit && <p className="text-sm text-slate-700">{status.assignedUnit}</p>}
                    {status && <p className="mt-1 text-xs text-slate-500">Updated <time dateTime={status.updatedAt}>{new Date(status.updatedAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}</time></p>}
                    {connection && <p className="mt-1 text-sm text-amber-900">{connection}</p>}
                </div>
                <div className="relative">
                    <div className="pointer-events-none absolute inset-x-[12.5%] top-4 h-0.5 bg-slate-200" aria-hidden="true">
                        <div className="h-full bg-teal-600 transition-[width] duration-500 motion-reduce:transition-none" style={{ width: progress / 3 * 100 + "%" }} />
                    </div>
                    <ol className="grid grid-cols-4 gap-0.5 text-center">
                    {steps.map((label, i) => (
                        <li key={label} aria-current={i === progress ? "step" : undefined} className="relative flex flex-col items-center gap-1.5 text-xs font-semibold">
                            <span className={cn("grid size-8 place-items-center rounded-full border", i <= progress
                                ? "border-teal-700 bg-teal-700 text-white" : "border-slate-200 bg-white text-slate-700")}>
                                {i < progress ? <Check aria-label="Complete" className="size-4" /> : i + 1}
                            </span>
                            <span>{label}</span>
                        </li>
                    ))}
                    </ol>
                </div>
            </section>
            {status && (
                <>
                    <section className="panel space-y-3 p-4 sm:p-5" aria-labelledby="survival-title">
                        <div className="flex flex-wrap items-center justify-between gap-1">
                            <h2 id="survival-title" className="flex items-center gap-2 font-bold"><ShieldCheck className="size-4 text-teal-700" /> Immediate safety steps</h2>
                            {subtitles && <span className="pill bg-teal-50 text-teal-900">{status.originalLanguage}</span>}
                        </div>
                        <ol className="list-decimal space-y-3 ps-5 text-sm">
                            {status.survivalSteps.native.map((step, i) => <li key={i}>
                                <p dir="auto" className="font-semibold text-slate-900">{step}</p>
                                {subtitles && <p lang="en" className="mt-0.5 text-xs text-slate-600">{status.survivalSteps.english[i]}</p>}
                            </li>)}
                        </ol>
                    </section>
                    <section className="panel space-y-2 p-4 sm:p-5">
                        <h2 className="flex items-center gap-2 font-bold"><MapPin className="size-4 text-teal-700" /> Nearby shelter or hospital</h2>
                        <p className="text-sm text-slate-600">Follow local officials’ directions and confirm the facility is open before traveling.</p>
                        {status.nearestShelter.grounded ? (
                            <div className="flex flex-wrap items-center gap-2">
                                <span className="text-sm font-semibold">{status.nearestShelter.title}</span>
                                <a className="ui-button whitespace-nowrap text-blue-800" translate="no" target="_blank" rel="noopener noreferrer"
                                    href={status.nearestShelter.url}>Google Maps <ExternalLink className="size-4" /></a>
                            </div>
                        ) : (
                            <a className="ui-button text-left text-blue-800" target="_blank" rel="noopener noreferrer"
                                href={status.nearestShelter.url}>{status.nearestShelter.title} <ExternalLink className="size-4 shrink-0" /></a>
                        )}
                    </section>
                </>
            )}
            <button type="button" className="ui-button w-full" onClick={onReset}>Submit Another Report</button>
        </>
    );
}
