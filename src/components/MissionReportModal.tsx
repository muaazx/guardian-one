"use client";

import { Download, Plane, Truck, Waves, X } from "lucide-react";
import { useEffect, useRef, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { dispatchedTeams, incidentTitle, priorityLabels, verificationLabel, words } from "@/lib/incident-display";
import { humanize, isCommandRecord, waitingApproval } from "@/lib/humanize";
import { useSimulationStore } from "@/lib/store";
import { cn } from "@/lib/utils";
import type { MissionReport, Priority } from "@/lib/types";
import { CascadeForecast } from "./CascadeForecast";

const subscribe = () => () => {};

function statusLabel(row: MissionReport["incidents_log"][number], teams: string[]) {
    if (row.auth_status === "DENIED") return "Dispatch declined";
    if (row.auth_status === "PENDING") return waitingApproval;
    if (row.status === "RESOLVED") return "Closed";
    if (teams.length) return "Dispatched";
    if (row.status === "TRIAGED") return "Reviewed";
    if (row.status === "ANALYZING") return "Reviewing";
    if (row.status === "PENDING") return "In queue";
    return humanize(row.status, "Review needed");
}

export function MissionReportModal() {
    const report = useSimulationStore(state => state.report);
    const open = useSimulationStore(state => state.isReportOpen);
    const setOpen = useSimulationStore(state => state.setIsReportOpen);
    const mounted = useSyncExternalStore(subscribe, () => true, () => false);
    const dialog = useRef<HTMLDialogElement>(null);

    useEffect(() => {
        const node = dialog.current;
        if (!node) return;
        if (open && report && !node.open) node.showModal();
        if (!open && node.open) node.close();
    }, [mounted, open, report]);

    if (!mounted) return null;

    const rows = report?.incidents_log.filter(row => !isCommandRecord(row)).map(row => ({
        ...row,
        dispatched: row.auth_status === "DENIED" || row.auth_status === "PENDING" ? [] : dispatchedTeams(row.assets),
    })) ?? [];
    const assetNames = new Set(rows.flatMap(row => row.dispatched));
    const counts = {
        air: [...assetNames].filter(team => team.startsWith("Air Rescue")).length,
        water: [...assetNames].filter(team => team.startsWith("Water Rescue")).length,
        ground: [...assetNames].filter(team => team.startsWith("Ground Team")).length,
    };
    const generated = report && new Date(report.generated_at).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });

    return createPortal(
        <dialog ref={dialog} onClose={() => setOpen(false)} aria-labelledby="report-title"
            className="report-dialog panel fixed inset-0 m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-[840px] overflow-y-auto text-slate-900 shadow-xl">
            {report && (
                <article className="space-y-6 p-5 sm:p-8">
                    <header className="flex flex-wrap items-start justify-between gap-3 border-b border-outline pb-5">
                        <div>
                            <div className="flex flex-wrap items-center gap-2">
                                <h2 id="report-title" className="text-xl font-extrabold tracking-tight">Incident Summary Report</h2>
                                <span className="pill bg-slate-100 text-slate-700">{report.classification === "OFFICIAL" ? "Official Record" : words(report.classification)}</span>
                            </div>
                            <p className="mt-2 text-xs text-slate-600">Generated {generated}</p>
                            <p className="mt-1 text-xs text-slate-600 tabular-nums">Report reference {report.report_id}</p>
                        </div>
                        <div className="no-print flex gap-2">
                            <button type="button" className="ui-button ui-primary" onClick={() => window.print()}><Download className="size-4" /> Download / Print PDF</button>
                            <button type="button" className="ui-button" aria-label="Close report" onClick={() => dialog.current?.close()}><X className="size-4" /></button>
                        </div>
                    </header>
                    <dl className="print-keep grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                        {[
                            { value: rows.length, label: "Emergency Reports", tone: "bg-slate-50 text-slate-900" },
                            { value: rows.filter(row => row.priority === "CRITICAL").length, label: "Urgent Alerts", tone: "bg-red-50 text-red-800" },
                            { value: assetNames.size, label: "Teams Dispatched", tone: "bg-teal-50 text-teal-900" },
                            { value: rows.filter(row => row.verification === "VERIFIED").length, label: "Verified Reports", tone: "bg-blue-50 text-blue-900" },
                        ].map(card => <div key={card.label} className={cn("flex flex-col rounded-xl border border-outline p-3", card.tone)}>
                            <dt className="order-2 mt-1 text-xs font-semibold">{card.label}</dt><dd className="text-2xl font-extrabold tabular-nums">{card.value}</dd>
                        </div>)}
                    </dl>
                    <section className="space-y-2 rounded-xl border border-outline bg-slate-50 p-4" aria-labelledby="report-summary">
                        <h3 id="report-summary" className="text-base font-extrabold">Executive Summary</h3>
                        <p className="text-sm leading-relaxed whitespace-pre-line text-slate-700">{humanize(report.executive_summary, "This report summarizes the emergency reports reviewed by Guardian One.")}</p>
                    </section>
                    <section className="print-keep space-y-2.5" aria-labelledby="report-teams">
                        <h3 id="report-teams" className="text-base font-extrabold">Dispatched Teams</h3>
                        <div className="flex flex-wrap gap-2">
                            {([[Plane, "Air Rescue", counts.air], [Waves, "Water Rescue", counts.water], [Truck, "Ground Teams", counts.ground]] as const).map(([Icon, label, count]) => (
                                <span key={label} className="pill border border-outline bg-white px-3 py-2 text-slate-700"><Icon className="size-4 text-brand" />{label} <b className="tabular-nums">{count}</b></span>
                            ))}
                        </div>
                    </section>
                    <section className="space-y-2.5" aria-labelledby="report-incidents">
                        <h3 id="report-incidents" className="text-base font-extrabold">Incident Log</h3>
                        <div className="overflow-x-auto rounded-xl border border-outline print:overflow-visible">
                            <table className="w-full border-collapse text-left text-xs">
                                <thead className="bg-slate-50 text-slate-700"><tr>
                                    {["Incident", "Urgency", "Verification", "Assigned Team", "Status"].map(label => <th key={label} scope="col" className="px-3 py-2.5 font-bold">{label}</th>)}
                                </tr></thead>
                                <tbody className="divide-y divide-outline">
                                    {rows.map(row => {
                                        const priority = priorityLabels[row.priority as Priority];
                                        const verification = verificationLabel(row.verification);
                                        return <tr key={row.id}>
                                            <th scope="row" className="px-3 py-2.5 align-top font-semibold">
                                                {incidentTitle(row.id, row.category)}
                                                {row.cascade_risk_15m && <div className="mt-2 font-normal"><CascadeForecast forecast={row} /></div>}
                                            </th>
                                            <td className="px-3 py-2.5">{priority ? <span className={cn("pill text-[11px]", priority.tone)}>{priority.label}</span> : "—"}</td>
                                            <td className="px-3 py-2.5"><span title={verification.description} className={cn("pill text-[11px]", verification.tone)}>{verification.label}</span></td>
                                            <td className="px-3 py-2.5">{row.dispatched.join(", ") || "—"}</td>
                                            <td className="px-3 py-2.5 text-slate-700">{statusLabel(row, row.dispatched)}</td>
                                        </tr>;
                                    })}
                                </tbody>
                            </table>
                        </div>
                    </section>
                    <section className="space-y-2" aria-labelledby="report-assessment">
                        <h3 id="report-assessment" className="text-base font-extrabold">Situational Assessment</h3>
                        <p className="text-sm leading-relaxed whitespace-pre-line text-slate-700">{humanize(report.situational_assessment, "See the incident log for current status and assigned teams.")}</p>
                    </section>
                </article>
            )}
        </dialog>,
        document.body,
    );
}
