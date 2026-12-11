import { serverDatabase } from "@/lib/demo-database";
import { toIncident, type IncidentRow } from "@/lib/demo-data";
import { citizenStatus, validTrackingToken, type PublicDispatchEvent } from "@/lib/sos-access";

const headers = { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" };
const events = ["HELD", "ASSIGNED", "EN_ROUTE", "ACKNOWLEDGED", "ON_SCENE", "RESOLVED", "DECLINED"];

export async function GET(request: Request) {
    const url = new URL(request.url);
    const id = url.searchParams.get("id") ?? "";
    const token = request.headers.get("authorization")?.match(/^Bearer ([\w-]+)$/)?.[1] ?? url.searchParams.get("token") ?? "";
    if (!validTrackingToken(id, token)) {
        return Response.json({ error: "Invalid tracking access." }, { status: 401, headers });
    }
    const db = serverDatabase();
    if (!db) return Response.json({ error: "Tracking is unavailable." }, { status: 503, headers });
    const signal = AbortSignal.any([request.signal, AbortSignal.timeout(4500)]);
    const [incident, dispatches] = await Promise.all([
        db.from("incidents").select("*").eq("id", id).like("source_ref", "SOS-%").abortSignal(signal).maybeSingle<IncidentRow>(),
        db.from("dispatches").select("asset_kind,dispatch_status,created_at").eq("incident_id", id)
            .in("dispatch_status", events).order("created_at", { ascending: false }).limit(20).returns<PublicDispatchEvent[]>().abortSignal(signal),
    ]);
    if (incident.error || dispatches.error) return Response.json({ error: "Tracking is temporarily unavailable." }, { status: 503, headers });
    if (!incident.data) return Response.json({ error: "This report is no longer available." }, { status: 404, headers });
    return Response.json(citizenStatus(toIncident(incident.data), dispatches.data), { headers });
}
