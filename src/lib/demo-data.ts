import type { AgentAuditLog, Incident } from "./types";

const detailKeys = [
    "raw_input", "reasoning_trace", "model_id", "analysis_mode", "analysis_error_codes", "display_reasoning", "coordinator_trace", "structural_damage",
    "flood_level", "assigned_assets", "mission_context", "people_safety", "extracted_address",
    "extracted_lat", "extracted_lng", "is_override", "command_intent", "auth_status", "auth_timeout_at",
    "grounding_queries", "nearby_places", "original_report", "english_report", "detected_language", "requires_logistics", "suggested_asset_type",
    "citizen_guidance", "cascade_risk_15m", "cascade_level",
    "responder_status", "acknowledged_at", "acknowledged_by", "backup_requested", "backup_requested_by",
    "backup_requested_at", "location_source", "manual_trace_required", "location_ambiguity",
    "conflicting_location",
] as const satisfies readonly (keyof Incident)[];

type IncidentDetails = Partial<Pick<Incident, typeof detailKeys[number]>> & { address?: string };

interface IncidentChanges {
    input_type?: Incident["type"];
    status?: Incident["status"];
    priority?: Incident["priority"];
    verification?: Incident["verification_status"];
    category?: string;
    required_asset?: Incident["required_asset"];
    requires_approval?: boolean;
    latitude?: number | null;
    longitude?: number | null;
    details: IncidentDetails;
}

export interface IncidentRow extends Required<IncidentChanges> {
    id: string;
    source_ref: string;
    created_at: string;
}

export type DemoWrite =
    | { action: "insert"; incident: Incident }
    | { action: "update"; id: string; updates: Partial<Incident> }
    | { action: "log"; id: string; log: AgentAuditLog };

export function incidentChanges(incident: Partial<Incident>): IncidentChanges {
    const details: IncidentDetails = Object.fromEntries(detailKeys
        .filter(key => incident[key] !== undefined)
        .map(key => [key, incident[key]]));
    if (typeof details.raw_input === "string" && details.raw_input.startsWith("data:")) {
        details.raw_input = "Voice or media input";
    }
    if (details.assigned_assets !== undefined) {
        details.assigned_assets = Array.isArray(details.assigned_assets)
            ? details.assigned_assets.filter(asset => typeof asset === "string")
            : [];
    }

    const changes: IncidentChanges = {
        input_type: incident.type,
        status: incident.status,
        priority: incident.priority,
        verification: incident.verification_status,
        category: incident.category,
        required_asset: incident.required_asset,
        requires_approval: incident.requires_human_auth,
        details,
    };
    if (incident.location) {
        const { lat, lng, address } = incident.location;
        const valid = Number.isFinite(lat) && Math.abs(lat) <= 90 && Number.isFinite(lng) && Math.abs(lng) <= 180;
        changes.latitude = valid ? lat : null;
        changes.longitude = valid ? lng : null;
        if (address !== undefined) details.address = address;
    }
    return changes;
}

export function toIncident(row: IncidentRow): Incident {
    const { address, raw_input, ...details } = row.details;
    return {
        ...details,
        id: row.source_ref,
        storage_id: row.id,
        raw_input: raw_input ?? "",
        timestamp: new Date(row.created_at).toISOString(),
        type: row.input_type,
        status: row.status,
        priority: row.priority ?? undefined,
        verification_status: row.verification,
        category: row.category ?? undefined,
        required_asset: row.required_asset ?? undefined,
        requires_human_auth: row.requires_approval,
        location: { lat: row.latitude ?? 0, lng: row.longitude ?? 0, address },
    };
}
