import { createClient } from "@supabase/supabase-js";
import { incidentChanges } from "./demo-data";
import type { Incident } from "./types";

export function serverDatabase() {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.SUPABASE_SECRET_KEY;
    if (!url || !key) return null;
    return createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });
}

export async function saveStreamAssessment(incident: Incident, assessment: Partial<Incident>, signal?: AbortSignal) {
    const db = serverDatabase();
    if (!db || !incident.storage_id) return;
    const changes = incidentChanges(assessment);
    // Keep the simulation in charge of Protocol Zero's hold and timer.
    if (incident.requires_human_auth || assessment.requires_human_auth) delete changes.status;
    const timeout = AbortSignal.timeout(2500);
    const { error } = await db.rpc("update_demo_incident", { incident_key: incident.storage_id, changes })
        .abortSignal(signal ? AbortSignal.any([signal, timeout]) : timeout);
    if (error) console.warn("[DEMO] Could not save streamed assessment", error.code);
}
