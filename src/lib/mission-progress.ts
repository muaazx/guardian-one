import type { Incident } from "./types";

export const missionPhases = ["signal", "review", "outlook", "response"] as const;
export type MissionPhase = typeof missionPhases[number];
export type AnalysisPhase = "review" | "outlook";

export function reviewLabel(type: Incident["type"]) {
    if (type === "AUDIO") return "Reviewing audio";
    if (type === "VIDEO") return "Reviewing video";
    if (type === "IMAGE") return "Reviewing photo";
    return "Reviewing report";
}

export function reviewDetail(type: Incident["type"]) {
    if (type === "AUDIO") return "Listening to the recording for distress and location clues.";
    if (type === "VIDEO" || type === "IMAGE") return "Checking visible damage, people at risk, and clues to the location.";
    return "Checking what happened, where it happened, and who may need help.";
}

export function responseLabel(incident: Incident, dispatching = false) {
    if (incident.auth_status === "DENIED") return "Dispatch declined";
    if (incident.responder_status === "RESOLVED" || incident.status === "RESOLVED") return "Report closed";
    if (incident.auth_status === "PENDING") return "Waiting for your approval";
    if (incident.responder_status === "EN_ROUTE") return "Team en route";
    if (incident.responder_status === "ON_SCENE") return "Team on scene";
    if (incident.assigned_assets?.some(unit => !/^(?:awaiting auth|aborted|no_action|system_update|acknowledged_action)$/i.test(unit))) return "Team dispatched";
    if (dispatching && incident.auth_status === "APPROVED") return "Dispatching team";
    if (incident.auth_status === "APPROVED") return "Dispatch approved";
    return "Ready for operator review";
}
