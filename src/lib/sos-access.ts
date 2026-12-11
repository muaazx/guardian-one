import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { validCoordinates } from "./field-data";
import type { Incident } from "./types";
import type { CitizenStatus, RescueStage, ShelterOption } from "./sos-tracking";
import { teamLabels, type Team } from "./incident-display";
import { citizenGuidance } from "./sos-guidance";
import { reportHazard } from "./cascade-risk";

const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;

export function createTrackingToken(id: string) {
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY;
    return key && uuid.test(id) ? createHmac("sha256", key).update("guardian-one:sos:status:v1:" + id).digest("base64url") : null;
}

export function validTrackingToken(id: string, token: string) {
    if (!/^[\w-]{43}$/.test(token)) return false;
    const expected = createTrackingToken(id);
    return !!expected && timingSafeEqual(Buffer.from(token, "ascii"), Buffer.from(expected, "ascii"));
}

export function shelterOption(incident: Incident): ShelterOption {
    const places = incident.nearby_places ?? [];
    const candidate = places.find(place => /\b(?:shelter|refugio|evacuation cent(?:er|re))\b/i.test(place.title)) ??
        places.find(place => /\b(?:hospital|trauma cent(?:er|re))\b/i.test(place.title));
    const url = candidate?.uri && URL.canParse(candidate.uri) ? new URL(candidate.uri) : null;
    if (candidate && url?.protocol === "https:" && (["maps.google.com", "maps.app.goo.gl"].includes(url.hostname) ||
        (url.hostname === "www.google.com" && /^\/maps(?:\/|$)/.test(url.pathname)))) {
        return { title: candidate.title, url: url.href, grounded: true };
    }
    const { lat, lng } = incident.location;
    const search = "https://www.google.com/maps/search/emergency+shelter+hospital/";
    return {
        title: "Open Nearest Emergency Shelter & Hospital",
        url: !incident.manual_trace_required && validCoordinates(lat, lng) ? search + "@" + lat + "," + lng + ",14z" : search,
        grounded: false,
    };
}

export interface PublicDispatchEvent {
    asset_kind: string | null;
    dispatch_status: string;
    created_at: string;
}

const visits = ["EN_ROUTE", "ACKNOWLEDGED", "ON_SCENE"];

export function citizenStatus(incident: Incident, dispatches: PublicDispatchEvent[]): CitizenStatus {
    const current = dispatches.find(event => event.dispatch_status === "ASSIGNED" || visits.includes(event.dispatch_status) || event.dispatch_status === "RESOLVED");
    const latest = dispatches[0];
    const denied = incident.auth_status === "DENIED";
    let stage: RescueStage;
    if (denied || incident.status === "RESOLVED" || incident.responder_status === "RESOLVED" || latest?.dispatch_status === "RESOLVED") stage = "RESOLVED";
    else if (incident.auth_status === "PENDING") stage = "AWAITING_APPROVAL";
    else if (current && (visits.includes(incident.responder_status ?? "") || visits.includes(current.dispatch_status))) stage = "EN_ROUTE";
    else if (current) stage = "DISPATCHED";
    else stage = incident.status === "TRIAGED" ? "TRIAGED" : "RECEIVED";

    const team = current?.asset_kind as Team | undefined;
    const guidance = incident.citizen_guidance ?? citizenGuidance(incident.original_report ?? "",
        reportHazard(incident.english_report, incident.original_report), incident.detected_language ?? "");

    return {
        reference: incident.id, stage, updatedAt: latest?.created_at ?? incident.timestamp,
        assignedUnit: team && Object.hasOwn(teamLabels, team) && !denied && stage !== "AWAITING_APPROVAL" ? teamLabels[team] : null,
        closedWithoutDispatch: stage === "RESOLVED" && (denied || !current),
        nearestShelter: shelterOption(incident), ...guidance,
    };
}
