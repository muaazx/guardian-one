import { coordinateIncident } from "@/agents/coordinator";
import { manageLogistics } from "@/agents/logistics";
import { generateMissionReport } from "@/agents/reporter";
import { serverDatabase } from "@/lib/demo-database";
import { authorizeOperation } from "@/lib/supabase-server";
import type { Incident } from "@/lib/types";

export async function POST(request: Request, { params }: { params: Promise<{ operation: string }> }) {
    const denied = await authorizeOperation(request);
    if (denied) return denied;
    const { operation } = await params;
    if (!["override", "dispatch", "report"].includes(operation)) {
        return Response.json({ error: "Operation unavailable." }, { status: 404 });
    }

    const body = await request.json().catch(() => null);
    if (!body) return Response.json({ error: "Invalid operation data." }, { status: 400 });
    try {
        if (operation === "report") {
            if (!Array.isArray(body.incidents) || !Array.isArray(body.logs)) {
                return Response.json({ error: "Invalid report data." }, { status: 400 });
            }
            return Response.json(await generateMissionReport(body.incidents, body.logs));
        }
        let incident: Incident | undefined = body.incident;
        if (typeof incident?.id !== "string" || typeof incident.raw_input !== "string" || !incident.location) {
            return Response.json({ error: "Invalid incident data." }, { status: 400 });
        }
        if (operation === "dispatch" && incident.storage_id) {
            const db = serverDatabase();
            if (!db) return Response.json({ error: "Dispatch storage unavailable." }, { status: 503 });
            const { data: record, error } = await db.from("incidents")
                .select("requires_approval, required_asset, details").eq("id", incident.storage_id).maybeSingle();
            if (error) return Response.json({ error: "Could not verify the dispatch decision." }, { status: 502 });
            if (!record || (record.requires_approval && (!["APPROVED", "DENIED"].includes(record.details.auth_status)
                || record.details.auth_status !== incident.auth_status))) {
                return Response.json({ error: "No matching operator decision is recorded." }, { status: 409 });
            }
            incident = { ...incident, requires_human_auth: record.requires_approval, required_asset: record.required_asset ?? incident.required_asset };
        }
        const options = { signal: request.signal, groundingPolicy: { disabled: incident.skip_search_grounding === true } };
        const result = operation === "dispatch"
            ? await manageLogistics(incident, undefined, options)
            : await coordinateIncident(incident, options);
        return Response.json({ ...result, skip_search_grounding: options.groundingPolicy.disabled });
    } catch {
        return Response.json({ error: "The requested operation could not complete." }, { status: 502 });
    }
}
