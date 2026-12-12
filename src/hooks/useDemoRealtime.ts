"use client";

import { useEffect } from "react";
import { toIncident, type IncidentRow } from "@/lib/demo-data";
import { demoRefreshEvent, demoRevision, settleDemoWrites } from "@/lib/demo-sync";
import { useSimulationStore } from "@/lib/store";
import { isActiveAlert } from "@/lib/humanize";
import { browserSupabase } from "@/lib/supabase-browser";

export function useDemoRealtime() {
    useEffect(() => {
        const configured = browserSupabase();
        if (!configured) return;
        const db = configured;
        let active = true;
        let reading = false;
        let needsRefresh = false;
        let timer: ReturnType<typeof setTimeout> | undefined;
        let knownIds = new Set<string>();
        let hasSnapshot = false;
        const receivedSOS = new Set<string>();

        async function refresh() {
            if (reading || !active) return;
            reading = true;
            try {
                do {
                    needsRefresh = false;
                    const revision = await settleDemoWrites();
                    const [incidentsResult, logsResult] = await Promise.all([
                        db.from("incidents").select("*").order("created_at").returns<IncidentRow[]>(),
                        db.from("agent_logs").select("agent,model_id,event_type,summary,created_at").order("created_at"),
                    ]);
                    if (!active) return;
                    if (revision !== demoRevision()) {
                        needsRefresh = true;
                        continue;
                    }
                    if (incidentsResult.error || logsResult.error) return;

                    const incidents = incidentsResult.data.map(toIncident);
                    const ids = new Set(incidentsResult.data.map(row => row.id));
                    const wasReset = knownIds.size > 0 && [...knownIds].every(id => !ids.has(id));
                    const newestSOS = incidents.findLast(incident => incident.id.startsWith("SOS-") && isActiveAlert(incident) &&
                        incident.storage_id && (receivedSOS.has(incident.storage_id) || (hasSnapshot && !knownIds.has(incident.storage_id))));
                    for (const id of ids) receivedSOS.delete(id);
                    knownIds = ids;
                    hasSnapshot = true;
                    if (wasReset) useSimulationStore.getState().resetSimulation();

                    const previous = useSimulationStore.getState();
                    const agentAuditLogs = logsResult.data.map(log => ({
                        agent: log.agent,
                        model_id: log.model_id ?? undefined,
                        action: log.event_type,
                        detail: log.summary,
                        timestamp: log.created_at,
                    }));
                    useSimulationStore.setState({
                        incidents: incidents.map(incident => ({
                            ...incident,
                            transcript_context: previous.incidents.find(item => item.storage_id === incident.storage_id)?.transcript_context,
                        })),
                        agentAuditLogs,
                        logs: previous.isPlaying ? previous.logs : agentAuditLogs.map(log =>
                            `[${log.agent}${log.model_id ? ` · ${log.model_id}` : ""}] ${log.detail}`
                        ),
                    });
                    if (newestSOS) useSimulationStore.getState().receiveSOS(newestSOS.id);
                } while (needsRefresh);
            } finally {
                reading = false;
            }
        }

        function scheduleRefresh() {
            needsRefresh = true;
            clearTimeout(timer);
            timer = setTimeout(() => void refresh(), 60);
        }

        const channel = db.channel("guardian-one-demo", {
            config: { postgres_changes_options: { wait: true } },
        });
        for (const table of ["incidents", "agent_logs", "dispatches"]) {
            channel.on("postgres_changes", { event: "*", schema: "public", table }, event => {
                if (table === "incidents" && event.eventType === "INSERT" && typeof event.new.id === "string" &&
                    typeof event.new.source_ref === "string" && event.new.source_ref.startsWith("SOS-")) receivedSOS.add(event.new.id);
                scheduleRefresh();
            });
        }
        channel.subscribe(status => {
            if (status === "SUBSCRIBED") scheduleRefresh();
        });
        window.addEventListener(demoRefreshEvent, scheduleRefresh);
        window.addEventListener("online", scheduleRefresh);
        window.addEventListener("focus", scheduleRefresh);
        scheduleRefresh();

        return () => {
            active = false;
            clearTimeout(timer);
            window.removeEventListener(demoRefreshEvent, scheduleRefresh);
            window.removeEventListener("online", scheduleRefresh);
            window.removeEventListener("focus", scheduleRefresh);
            void db.removeChannel(channel);
        };
    }, []);
}
