import type { Incident } from "./types";
import type { RescueStage } from "./sos-tracking";

export const unclearCommand = "Didn't catch a specific action — no units were sent. Try asking for a status update or naming a location.";
export const quickEstimate = "Quick safety estimate (AI busy)";
export const approximateLocation = "Approximate location pending";
export const waitingApproval = "Waiting for your approval";

const labels: Record<string, string> = {
    COORDINATOR: "Dispatch Router", TRIAGE: "Urgency Review", SURVEILLANCE: "Visual Analysis", LOGISTICS: "Unit Planner",
    AIR: "Air Rescue", MARINE: "Water Rescue", GROUND: "Ground Team",
    INVALID_COMMAND: unclearCommand, NO_ACTION: unclearCommand,
    RATE_LIMITED_FALLBACK: quickEstimate, MANUAL_REVIEW: "Operator review needed",
    UNVERIFIED: "Needs review", VERIFIED: "Verified", HISTORICAL: "Past report",
    AWAITING_APPROVAL: waitingApproval, PENDING_APPROVAL: waitingApproval, AWAITING_AUTH: waitingApproval,
    MANUAL_TRACE_REQUIRED: approximateLocation, GPS_DEFAULT: "Reported location", SIGNAL_TRIANGULATION: "Estimated location",
    VISUAL_LANDMARK: "Location estimated from footage", COMMAND_OVERRIDE: "Command check-in",
    SYSTEM_UPDATE: "Status checked", SYSTEM_OFFLINE: "Review needed", ACKNOWLEDGED_ACTION: "Update received",
    APPROVED: "Approved", DENIED: "Declined", ASSIGNED: "Assigned", ACKNOWLEDGED: "Accepted",
    PENDING: "In queue", ANALYZING: "Reviewing", TRIAGED: "Reviewed", RESOLVED: "Closed", DISPATCHED: "Dispatched",
    EN_ROUTE: "En route", ON_SCENE: "On scene", BACKUP_REQUESTED: "Backup requested",
    CRITICAL: "Urgent", HIGH: "High", MEDIUM: "Medium", MODERATE: "Moderate", LOW: "Low",
    AUDIO: "Voice recording", TEXT: "Written report", VIDEO: "Video", IMAGE: "Photo",
};

export const citizenStageLabel: Record<RescueStage, string> = {
    RECEIVED: "Report received", TRIAGED: "Initial review complete", AWAITING_APPROVAL: "Waiting for operator approval",
    DISPATCHED: "Team dispatched", EN_ROUTE: "Team en route", RESOLVED: "Report closed",
};

const prefixes = /^(?:(?:[-*•]\s*)?\[(?:command[\s_]+override|user context|protocol zero(?: sanctioned)?|system|(?:coordinator|triage|surveillance|logistics|responder)(?:\s*·[^\]]+)?|\d+s)\]\s*[:–—-]?\s*|(?:exercise\s+[A-Z0-9-]+|transcript\s+alert|transcript|alert|command[\s_]+override|reported\s+signal|voice\s+report)\s*:\s*)+/i;
const legacyNoAction = /(?:\b(?:INVALID_COMMAND|NO_ACTION)\b|command (?:marked invalid|rejected by coordinator|rejected as vague)|no action(?: was)? (?:taken|requested))/i;
const modelUnavailable = /\b(?:(?:Gemini|AI) (?:is )?(?:busy|unavailable|offline)|model chain unavailable|resource exhausted|quota (?:exhausted|exceeded)|DEADLINE_EXCEEDED|RESOURCE_EXHAUSTED|API_KEY_INVALID)\b/i;
const codePattern = new RegExp("\\b(?:" + Object.keys(labels).filter(key => !/^(?:AIR|GROUND|MARINE|VIDEO|TEXT|IMAGE|HIGH|LOW|MEDIUM|MODERATE)$/.test(key)).join("|") + ")\\b|\\b(?:AIR|MARINE|GROUND|VIDEO|TEXT|IMAGE|HIGH|LOW|MEDIUM|MODERATE)\\b", "g");

export function humanize(value?: string, fallback = ""): string {
    if (!value) return fallback;
    if (legacyNoAction.test(value)) return unclearCommand;
    const clean = value.trim().replace(prefixes, "");
    if (!clean) return fallback;
    if (/^rate[- ]limited fallback|^RATE_LIMITED_FALLBACK\b|^logistics fallback|^quick safety estimate/i.test(clean)) return quickEstimate;
    if (modelUnavailable.test(clean) || /^(?:failed to generate|system failure|system offline|offline fallback|error[:\s]|API key missing)/i.test(clean)) return fallback || "This update is temporarily unavailable.";
    if (Object.hasOwn(labels, clean.toUpperCase())) return labels[clean.toUpperCase()];
    const formatted = clean
        .replace(/\b[A-Z]+-DELTA-0*(\d+)\b/g, (code, number) => {
            const team = labels[code.split("-")[0]];
            return team ? team + " " + number : "Assigned team";
        })
        .replace(/\b(?:EVT|CMD)-[A-Z\d-]+\b/gi, "")
        .replace(/\[(?:\w+_)+\w+\]/g, "")
        .replace(/\b(?:gemini-[\w.-]+|HTTP\s+\d{3})\b/gi, "")
        .replace(/\b(?:Needs Check|Location needs (?:a manual |a )?check|Awaiting (?:Protocol Zero|approval))\b/gi, phrase =>
            /location/i.test(phrase) ? approximateLocation : /^needs/i.test(phrase) ? "Needs review" : waitingApproval)
        .replace(codePattern, match => labels[match] ?? match)
        .replace(/\b[A-Z0-9]+(?:_[A-Z0-9]+)+\b/g, token => token.toLowerCase().replaceAll("_", " "))
        .replace(/^[:\s·–—-]+|[:\s·–—-]+$/g, "")
        .replace(/[ \t]{2,}/g, " ");
    return /[\p{L}\p{N}]/u.test(formatted) ? formatted.replace(/^\p{Ll}/u, letter => letter.toUpperCase()) : fallback;
}

type IncidentIdentity = Pick<Incident, "id" | "category" | "is_override"> & { type?: string };

export function isCommandRecord(record: IncidentIdentity) {
    return /^cmd-/i.test(record.id) || record.type?.toUpperCase() === "COMMAND" ||
        record.is_override === true || /^\[?command[\s_-]+override(?:$|\]|\s*:)/i.test(record.category?.trim() ?? "");
}

export function isActiveAlert(incident: Incident) {
    return !isCommandRecord(incident) && incident.status !== "RESOLVED" && incident.responder_status !== "RESOLVED";
}

export function incidentActivity(incident: Incident) {
    if (incident.auth_status === "DENIED") return "Dispatch declined";
    if (incident.status === "RESOLVED" || incident.responder_status === "RESOLVED") return "Report closed";
    if (incident.backup_requested) return "Backup requested";
    if (incident.responder_status === "ON_SCENE") return "Team on scene";
    if (incident.responder_status === "EN_ROUTE") return "Team en route";
    if (incident.auth_status === "APPROVED") return "Dispatch approved";
    if (incident.auth_status === "PENDING") return waitingApproval;
    if (incident.status === "ANALYZING") return "Review underway";
    if (incident.status === "PENDING") return "Report received";
    return "Initial review complete";
}

export function nextStep(incident: Incident) {
    if (incident.auth_status === "PENDING") return "Review the request on the map panel and approve or decline dispatch.";
    if (incident.responder_status === "EN_ROUTE") return "Watch for the team's next update in Field Responders.";
    if (incident.auth_status === "APPROVED" || incident.assigned_assets?.some(asset => !/^(awaiting auth|aborted|no_action|system_update|acknowledged_action)$/i.test(asset))) {
        return "Check Field Responders for team updates.";
    }
    if (incident.manual_trace_required) return "Confirm the location before directing a team.";
    if (incident.status === "PENDING" || incident.status === "ANALYZING") return "Review the source while the initial assessment is underway.";
    if (incident.verification_status !== "VERIFIED") return "Check the original report and confirm details before sending a team.";
    return "Review the report and decide whether a team is needed.";
}
