import type { Incident, Priority } from "./types";
import { humanize, quickEstimate } from "./humanize";

const seedTitles: Record<string, string> = {
    "EVT-AUDIO-001": "Emergency call in New York City",
    "EVT-VIDEO-001": "Street-level emergency in Seoul",
    "EVT-VIDEO-002": "Coastal incident at Marine Drive",
    "EVT-TEXT-001": "Dam breach at Oroville",
    "EVT-BIO-002": "Hazardous spill on I-95",
    "EVT-DAM-002": "Drone survey at Hoover Dam",
    "EVT-AUDIO-002": "Emergency call in Ottawa",
    "EVT-CYBER-003": "Water treatment safety alert",
    "EVT-FAKE-002": "Discreet call for help",
    "EVT-CYBER-005": "Air traffic safety alert at JFK",
    "EVT-AUTH-001": "Flood rescue at Georgetown Waterfront",
};

export const priorityLabels: Record<Priority, { label: string; tone: string }> = {
    CRITICAL: { label: "Urgent", tone: "bg-red-50 text-red-800" },
    HIGH: { label: "High", tone: "bg-amber-100 text-amber-900" },
    MEDIUM: { label: "Medium", tone: "bg-blue-50 text-blue-800" },
    LOW: { label: "Low", tone: "bg-teal-50 text-teal-800" },
};

export const teamLabels = { AIR: "Air Rescue", MARINE: "Water Rescue", GROUND: "Ground Team" } as const;
export type Team = keyof typeof teamLabels;

export function words(value: string) {
    return humanize(value);
}

export function incidentTitle(id: string, category?: string) {
    return seedTitles[id] ?? (category && !/^(UNKNOWN|UNCATEGORIZED)$/i.test(category)
        ? humanize(category, "Emergency report")
        : "Emergency report");
}

export function teamLabel(value?: string) {
    if (!value || /^(General|AWAITING AUTH|ABORTED|NO_ACTION|SYSTEM_UPDATE|ACKNOWLEDGED_ACTION)$/i.test(value)) return "";
    const role = value.split(/[\s_-]/)[0]?.toUpperCase() as Team;
    if (!(role in teamLabels)) {
        if (/\b(boat|marine|sea rescue|water rescue)\b/i.test(value)) return teamLabels.MARINE;
        if (/\b(helicopter|airlift|drone|air rescue)\b/i.test(value)) return teamLabels.AIR;
        if (/\b(ambulance|patrol|fire truck|medical unit|hazmat team|ground team)\b/i.test(value)) return teamLabels.GROUND;
        return words(value);
    }
    const unit = value.match(/\d+$/)?.[0];
    return unit ? `${teamLabels[role]} ${Number(unit)}` : teamLabels[role];
}

export function dispatchedTeams(assets?: string[]) {
    return [...new Set(assets?.map(teamLabel).filter(Boolean)) ?? []];
}

export function verificationLabel(value?: Incident["verification_status"]) {
    if (value === "VERIFIED") return { label: "Verified", tone: "bg-emerald-50 text-emerald-800" };
    if (value === "HISTORICAL") return { label: "Historical", tone: "bg-slate-100 text-slate-700" };
    return { label: "Needs review", tone: "bg-amber-50 text-amber-900", description: "The location or details still need independent confirmation." };
}

export function timeLabel(timestamp: string) {
    return new Date(timestamp).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
}

export function hasMapLocation(incident?: Incident) {
    const location = incident?.location;
    return !!location && Number.isFinite(location.lat) && Math.abs(location.lat) <= 90 &&
        Number.isFinite(location.lng) && Math.abs(location.lng) <= 180 && (location.lat !== 0 || location.lng !== 0);
}

export function incidentMapsUrl(incident: Incident) {
    if (incident.manual_trace_required) return null;
    const query = hasMapLocation(incident) ? `${incident.location.lat},${incident.location.lng}`
        : (incident.extracted_address || incident.location.address)?.trim();
    if (!query || /^(unknown(?: sector| location)?|n\/?a|command[_ ]center)$/i.test(query)) return null;
    return `https://www.google.com/maps/search/?${new URLSearchParams({ api: "1", query })}`;
}

export function signalSummary(incident: Incident) {
    if (incident.analysis_mode === "RATE_LIMITED_FALLBACK") return quickEstimate;
    const input = [incident.english_report, ...(incident.display_reasoning ?? []), incident.mission_context, incident.raw_input]
        .filter(value => value && !/^(?:\/|https?:|data:|Voice or media input$)/i.test(value.trim()))
        .map(value => humanize(value))
        .find(Boolean);
    return input || humanize(incident.extracted_address || incident.location.address, "Open the report to see what was shared.");
}
