"use client";

import { ArrowUpRight, CheckCircle2, Headset, MapPin, Navigation, Plane, Radio, Truck, Waves } from "lucide-react";
import { useState } from "react";
import { IncidentConditions } from "@/components/IncidentConditions";
import { WorkspaceHeader } from "@/components/WorkspaceHeader";
import { useSimulationStore } from "@/lib/store";
import { dispatchedTeams, incidentMapsUrl, incidentTitle, priorityLabels, signalSummary, teamLabels, timeLabel, type Team } from "@/lib/incident-display";
import { cn } from "@/lib/utils";
import type { Incident } from "@/lib/types";

const teamIcons = { AIR: Plane, MARINE: Waves, GROUND: Truck };
const teams = Object.keys(teamLabels) as Team[];
const waitingAssets = ["AWAITING AUTH", "ABORTED", "NO_ACTION"];

function isBroadcast(incident: Incident) {
    return incident.type === "COMMAND" || incident.is_override || incident.category === "COMMAND_OVERRIDE";
}

function isUndispatchedSOS(incident: Incident) {
    return incident.id.startsWith("SOS-") && incident.status !== "RESOLVED" && !incident.assigned_assets?.length;
}

function isAssignment(incident: Incident, team: Team) {
    if (incident.status === "PENDING" || incident.status === "ANALYZING") return false;
    if (isBroadcast(incident)) return true;
    if (isUndispatchedSOS(incident)) return false;
    if (incident.requires_human_auth && incident.auth_status !== "APPROVED") return false;
    // An accepted assignment stays with its responder if later analysis recommends a different team.
    if (incident.acknowledged_by) {
        const owner = teams.find(role => incident.acknowledged_by?.startsWith(role + "-"));
        if (owner) return owner === team;
    }
    return incident.required_asset === team && (!incident.requires_human_auth ||
        !!incident.assigned_assets?.some(asset => !waitingAssets.includes(asset)));
}

function Assignment({ incident, team }: { incident: Incident; team: Team }) {
    const title = incidentTitle(incident.id, incident.category);
    const priority = incident.priority && priorityLabels[incident.priority];
    const accepted = ["ACKNOWLEDGED", "EN_ROUTE", "ON_SCENE", "RESOLVED"].includes(incident.responder_status ?? "");
    const status = incident.responder_status === "ON_SCENE" ? "On scene" : incident.responder_status === "RESOLVED" ? "Resolved" : "En route";
    const mapsUrl = incidentMapsUrl(incident);

    function accept() {
        const { updateIncident, addLog, showNotification, time } = useSimulationStore.getState();
        const unit = `${team}-DELTA-01`;
        updateIncident(incident.id, { responder_status: "EN_ROUTE", acknowledged_at: new Date().toISOString(), acknowledged_by: unit });
        addLog(`[${time}s] [RESPONDER] ${unit} accepted ${incident.id}`);
        showNotification("Assignment accepted. Your team is en route.", "success");
    }

    function backup() {
        const { updateIncident, addLog, showNotification, time } = useSimulationStore.getState();
        const unit = `${team}-DELTA-01`;
        updateIncident(incident.id, { backup_requested: true, backup_requested_by: unit, backup_requested_at: new Date().toISOString() });
        addLog(`[${time}s] [RESPONDER] ${unit} requested backup for ${incident.id}`);
        showNotification("Backup requested.", "success");
    }

    function resolve() {
        const { updateIncident, showNotification } = useSimulationStore.getState();
        updateIncident(incident.id, { responder_status: "RESOLVED" });
        showNotification("Assignment marked resolved.", "success");
    }

    return (
        <article className="panel space-y-3 p-4 sm:p-5">
            <div className="flex flex-wrap items-center gap-2">
                {priority && <span className={cn("pill", priority.tone)}>{priority.label}</span>}
                {accepted && <span className="pill bg-emerald-50 text-emerald-800"><CheckCircle2 className="size-3.5" />{status}</span>}
                {incident.backup_requested && <span className="pill bg-amber-50 text-amber-900">Backup requested</span>}
                <time dateTime={incident.timestamp} className="ml-auto text-xs text-slate-500 tabular-nums">{timeLabel(incident.timestamp)}</time>
            </div>
            <div>
                <h3 className="text-base font-extrabold tracking-tight">{title}</h3>
                <p className="mt-1 text-sm leading-relaxed text-slate-700">{signalSummary(incident)}</p>
            </div>
            {(incident.extracted_address || incident.location.address) && <p className="flex items-start gap-1.5 text-[13px] text-slate-600"><MapPin className="mt-0.5 size-4 shrink-0 text-brand" />{incident.extracted_address || incident.location.address}</p>}
            <IncidentConditions incident={incident} />
            <div className="flex flex-wrap gap-2 border-t border-outline pt-3">
                {!accepted && <button type="button" className="ui-button ui-primary" onClick={accept}><Navigation className="size-4" /> Accept &amp; En Route</button>}
                {mapsUrl && <a className="ui-button text-blue-700" href={mapsUrl} target="_blank" rel="noopener noreferrer"><ArrowUpRight className="size-4" /> Open in Google Maps</a>}
                {incident.responder_status !== "RESOLVED" && <button type="button" className="ui-button" onClick={backup} disabled={incident.backup_requested}><Headset className="size-4" /> {incident.backup_requested ? "Backup Requested" : "Request Backup"}</button>}
                {incident.id.startsWith("SOS-") && accepted && incident.responder_status !== "RESOLVED" && (
                    <button type="button" className="ui-button" onClick={resolve}><CheckCircle2 className="size-4" /> Mark Resolved</button>
                )}
            </div>
        </article>
    );
}

export default function ResponderPage() {
    const incidents = useSimulationStore(state => state.incidents);
    const [selected, setSelected] = useState<Team>("AIR");
    const assignments = incidents.filter(item => isAssignment(item, selected)).toReversed();
    const active = assignments.filter(incident => incident.responder_status !== "RESOLVED").length;
    const updates = incidents.filter(incident => isAssignment(incident, selected)).toReversed().slice(0, 6);

    return (
        <div className="flex min-h-dvh flex-col">
            <WorkspaceHeader current="responder" />
            <div className="border-b border-outline bg-white">
                <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-5">
                    <div role="group" aria-label="Responder teams" className="flex flex-wrap gap-1 rounded-xl bg-slate-100 p-1">
                        {teams.map(team => {
                            const Icon = teamIcons[team];
                            return <button type="button" key={team} aria-pressed={selected === team} onClick={() => setSelected(team)}
                                className={cn("flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-bold sm:px-3 sm:text-sm", selected === team ? "bg-white text-brand shadow-sm" : "text-slate-600 hover:text-slate-900")}>
                                <Icon className="size-4" />{teamLabels[team]}
                            </button>;
                        })}
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
                        <span className="font-semibold">Unit: {teamLabels[selected]} 1</span>
                        <span className="pill bg-blue-50 text-blue-800 tabular-nums">{active} Active {active === 1 ? "Assignment" : "Assignments"}</span>
                    </div>
                </div>
            </div>
            <main className="mx-auto grid w-full max-w-7xl flex-1 gap-6 px-4 py-6 sm:px-5 lg:grid-cols-[minmax(0,2fr)_minmax(270px,1fr)]">
                <section className="min-w-0 space-y-4" aria-labelledby="assignments-title">
                    <h1 id="assignments-title" className="text-xl font-extrabold tracking-tight">Your Active Assignments</h1>
                    {incidents.filter(incident => isUndispatchedSOS(incident) &&
                        (incident.required_asset === selected || ((!incident.required_asset || incident.required_asset === "General") && selected === "GROUND"))).map(incident => (
                        <article key={incident.id} className="panel space-y-2 p-4">
                            <span className="pill bg-amber-50 text-amber-900">{incident.auth_status === "PENDING" ? "Awaiting Protocol Zero" : "Awaiting Command dispatch"}</span>
                            <h3 className="font-bold">{incidentTitle(incident.id, incident.category)}</h3>
                            <p className="text-sm text-slate-700">{signalSummary(incident)}</p>
                            <IncidentConditions incident={incident} />
                        </article>
                    ))}
                    {assignments.length ? assignments.map(incident => <Assignment key={incident.id} incident={incident} team={selected} />) : (
                        <div className="panel flex min-h-56 flex-col items-center justify-center px-5 text-center">
                            <span className="mb-3 grid size-11 place-items-center rounded-xl bg-teal-50 text-brand"><Radio className="size-5" /></span>
                            <p className="font-heading text-sm font-bold">No assignments for {teamLabels[selected]}</p>
                            <p className="mt-1 text-sm text-slate-600">New assignments from Command will appear here.</p>
                        </div>
                    )}
                </section>
                <aside className="min-w-0 space-y-4" aria-labelledby="updates-title">
                    <h2 id="updates-title" className="text-xl font-extrabold tracking-tight">Updates from Command</h2>
                    <div className="panel divide-y divide-outline px-4">
                        {updates.length ? updates.map(incident => {
                            const assigned = dispatchedTeams(incident.acknowledged_by ? [incident.acknowledged_by] : incident.assigned_assets);
                            const title = incidentTitle(incident.id, incident.category);
                            const update = isBroadcast(incident) ? incident.command_intent || signalSummary(incident) : incident.auth_status === "APPROVED"
                                ? `Dispatch approved for ${title}` : assigned.length ? `${assigned.join(", ")} assigned to ${title}` : `New assignment: ${title}`;
                            return (
                                <div key={incident.id} className="flex gap-3 py-3.5">
                                    <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-teal-50 text-brand"><CheckCircle2 className="size-4" /></span>
                                    <div className="min-w-0">
                                        <time dateTime={incident.timestamp} className="text-xs text-slate-500 tabular-nums">{timeLabel(incident.timestamp)}</time>
                                        <p className="mt-0.5 text-[13px] leading-relaxed font-semibold text-slate-800">{update}</p>
                                    </div>
                                </div>
                            );
                        }) : <p className="py-5 text-sm text-slate-600">No updates from Command yet.</p>}
                    </div>
                </aside>
            </main>
            <footer className="mx-auto w-full max-w-7xl px-4 pt-3 pb-6 text-xs text-slate-600 sm:px-5">Guardian One · Field Responders</footer>
        </div>
    );
}
