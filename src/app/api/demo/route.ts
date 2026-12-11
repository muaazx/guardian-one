import { incidentChanges, type DemoWrite } from "@/lib/demo-data";
import { serverDatabase } from "@/lib/demo-database";
import { authorizeOperation } from "@/lib/supabase-server";

const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const validId = (value: unknown) => typeof value === "string" && uuid.test(value);

export async function POST(request: Request) {
    const denied = await authorizeOperation(request);
    if (denied) return denied;
    const db = serverDatabase();
    if (!db) return Response.json({ error: "Supabase is not configured." }, { status: 503 });

    const write: DemoWrite | null = await request.json().catch(() => null);
    if (write?.action === "insert" && validId(write.incident?.storage_id) && typeof write.incident.id === "string") {
        const incident = write.incident;
        const { error } = await db.from("incidents").upsert({
            ...incidentChanges(incident),
            id: incident.storage_id,
            source_ref: incident.id,
            input_type: incident.type ?? "TEXT",
            created_at: incident.timestamp,
        }, { onConflict: "id", ignoreDuplicates: true });
        if (!error) return Response.json({ ok: true });
        console.error("Demo incident insert failed", error.code);
        return Response.json({ error: "Could not add the demo incident." }, { status: error.code === "23505" ? 409 : 502 });
    }
    if (write?.action === "update" && validId(write.id) && write.updates && typeof write.updates === "object") {
        const { data, error } = await db.rpc("update_demo_incident", {
            incident_key: write.id,
            changes: incidentChanges(write.updates),
        });
        if (!error && data) return Response.json({ ok: true });
        if (error) console.error("Demo incident update failed", error.code);
        return Response.json({ error: "Could not update the demo incident." }, { status: error ? 502 : 409 });
    }
    if (write?.action === "log" && validId(write.id) && typeof write.log?.detail === "string"
        && typeof write.log.agent === "string" && typeof write.log.action === "string") {
        const { error } = await db.from("agent_logs").insert({
            incident_id: write.id,
            agent: write.log.agent.slice(0, 100),
            model_id: write.log.model_id?.slice(0, 100),
            event_type: write.log.action.slice(0, 100),
            summary: write.log.detail.slice(0, 4000),
        });
        if (!error) return Response.json({ ok: true });
        console.error("Demo log insert failed", error.code);
        return Response.json({ error: "Could not add the demo log." }, { status: error.code === "23503" ? 409 : 502 });
    }
    return Response.json({ error: "Invalid demo update." }, { status: 400 });
}

export async function DELETE(request: Request) {
    const denied = await authorizeOperation(request);
    if (denied) return denied;
    const db = serverDatabase();
    if (!db) return Response.json({ error: "Supabase is not configured." }, { status: 503 });
    const { error } = await db.from("incidents").delete().not("id", "is", null);
    if (!error) return Response.json({ ok: true });
    console.error("Demo reset failed", error.code);
    return Response.json({ error: "Could not reset the shared demo." }, { status: 502 });
}
