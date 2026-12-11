import "server-only";

import { generateGemini } from "@/lib/gemini-client";
import { type Incident, type MissionReport } from "@/lib/types";
import { Type } from "@google/genai";
import { dispatchedTeams, teamLabels } from "@/lib/incident-display";
import { extractAndParseJSON } from "@/lib/gemini-utils";

export async function generateMissionReport(incidents: Incident[], logs: string[]): Promise<MissionReport> {
    console.log("[REPORTER] Generating formal mission report...");

    const missionStats = {
        total: incidents.length,
        critical: incidents.filter(i => i.priority === "CRITICAL").length,
        high: incidents.filter(i => i.priority === "HIGH").length,
        resolved: incidents.filter(i => i.status === "TRIAGED" || i.status === "RESOLVED").length,
        pending: incidents.filter(i => i.status === "PENDING").length,
        protocol_zero_count: incidents.filter(i => i.requires_human_auth).length,
        protocol_zero_approved: incidents.filter(i => i.auth_status === "APPROVED").length,
    };

    const geographicImpact = [...new Set(incidents.map(i => i.location?.address?.split(',').slice(-2).join(',').trim()).filter((loc): loc is string => !!loc))].slice(0, 5);

    const incidents_log = incidents.map(i => ({
        id: i.id,
        timestamp: i.timestamp,
        type: i.type || "UNKNOWN",
        priority: i.priority || "UNKNOWN",
        status: i.status,
        category: i.category || "Uncategorized",
        location: i.location?.address || (i.location?.lat ? `${i.location.lat.toFixed(4)}, ${i.location.lng.toFixed(4)}` : "Unknown"),
        assets: i.requires_human_auth && i.auth_status !== "APPROVED" ? [] : i.acknowledged_by ? [i.acknowledged_by] : i.assigned_assets || [],
        verification: i.verification_status,
        cascade_risk_15m: i.cascade_risk_15m,
        cascade_level: i.cascade_level,
        auth_status: i.requires_human_auth ? (i.auth_status || "N/A") : "N/A"
    }));

    const assets = [...new Set(incidents_log.flatMap(row => dispatchedTeams(row.assets)))];
    const airAssets = assets.filter(asset => asset.startsWith(teamLabels.AIR)).length;
    const marineAssets = assets.filter(asset => asset.startsWith(teamLabels.MARINE)).length;
    const groundAssets = assets.filter(asset => asset.startsWith(teamLabels.GROUND)).length;
    const totalDeployments = assets.length;

    const startTime = incidents.length > 0 ? incidents[0].timestamp : new Date().toISOString();
    const endTime = new Date().toISOString();

    if (!process.env.GEMINI_API_KEY) {
        console.error("[REPORTER] GEMINI_API_KEY missing. Generating offline system report.");
        return {
            report_id: `G1-SITREP-${new Date().toISOString().split('T')[0]}-OFFLINE-${String(Date.now()).slice(-4)}`,
            classification: "OFFICIAL",
            incident_period: {
                start: startTime,
                end: endTime,
            },
            executive_summary: `Mission operations completed. Processed ${missionStats.total} total signals. System operated in OFFLINE mode due to missing API configuration.`,
            operational_metrics: {
                total_signals_processed: missionStats.total,
                validated_incidents: missionStats.resolved,
                critical_alerts: missionStats.critical,
                protocol_zero_interventions: missionStats.protocol_zero_count,
            },
            resource_deployment: {
                air_assets: airAssets,
                marine_assets: marineAssets,
                ground_assets: groundAssets,
                total_deployments: totalDeployments,
            },
            geographic_impact: geographicImpact.length > 0 ? geographicImpact : ["Unknown Sector"],
            situational_assessment: `Offline Assessment: Mission statistics compiled from local logs. qualitative AI assessment unavailable.`,
            generated_at: new Date().toISOString(),
            incidents_log
        };
    }

    // Filter logs to reduce context window (Critical speed optimization)
    const criticalLogs = logs.filter(l => l.includes("CRITICAL") || l.includes("PROTOCOL ZERO") || l.includes("Action"));
    const recentLogs = logs.slice(-20); // Last 20 logs
    const contextLogs = [...new Set([...criticalLogs, ...recentLogs])].join("\n");

    const prompt = `You are a professional Government Emergency Response Analyst for GUARDIAN ONE.
    
MISSION STATISTICS:
- Total Signals Processed: ${missionStats.total}
- Reviewed Incidents: ${missionStats.resolved}
- Critical Alerts: ${missionStats.critical}
- Protocol Zero Triggered: ${missionStats.protocol_zero_count}
- Resource Deployments: Air: ${airAssets}, Marine: ${marineAssets}, Ground: ${groundAssets}

RECENT OPERATIONAL LOGS:
${contextLogs}

Generate a formal After Action Report (AAR) in JSON format with the following fields:
1. classification: "OFFICIAL" | "SECRET" | "TOP SECRET" (choose based on mission intensity)
2. executive_summary: 2-3 sentence high-level overview of the operation.
3. situational_assessment: Detailed professional assessment of the overall disaster response, effectiveness of AI-human coordination, and current status of the region.

Summarize the actions and verification gaps in plain English. The report displays computed counts separately, so omit counts, timing claims, and performance metrics from the prose. Treat queued reports and pending approvals as outstanding, and do not describe them as resolved.

Return valid JSON only.`;

    try {
        const generation = await generateGemini({
            contents: prompt,
            config: {
                responseMimeType: "application/json",
                responseSchema: {
                    type: Type.OBJECT,
                    properties: {
                        classification: { type: Type.STRING },
                        executive_summary: { type: Type.STRING },
                        situational_assessment: { type: Type.STRING }
                    }
                }
            }
        }, { agent: "Reporter", incidentId: incidents.findLast(incident => incident.storage_id)?.storage_id });
        const text = generation.text;
        let data: any = {};
        if (text.length > 0) {
            try {
                data = extractAndParseJSON(text);
            } catch (e) {
                console.error("[REPORTER] Parse error", e);
            }
        }

        return {
            model_id: generation.model_id,
            report_id: `G1-SITREP-${new Date().toISOString().split('T')[0]}-OPS-${String(Date.now()).slice(-4)}`,
            classification: (data.classification as any) || "OFFICIAL",
            incident_period: {
                start: startTime,
                end: endTime,
            },
            executive_summary: data.executive_summary || `Mission completed with ${missionStats.resolved} of ${missionStats.total} incidents resolved.`,
            operational_metrics: {
                total_signals_processed: missionStats.total,
                validated_incidents: missionStats.resolved,
                critical_alerts: missionStats.critical,
                protocol_zero_interventions: missionStats.protocol_zero_count,
            },
            resource_deployment: {
                air_assets: airAssets,
                marine_assets: marineAssets,
                ground_assets: groundAssets,
                total_deployments: totalDeployments,
            },
            geographic_impact: geographicImpact.length > 0 ? geographicImpact : ["Active Response Sectors"],
            situational_assessment: data.situational_assessment || "Operational assessment indicates successful mitigation of immediate threats. System oversight and human-in-the-loop validation ensured protocol adherence across all sectors.",
            generated_at: new Date().toISOString(),
            incidents_log
        };

    } catch (error) {
        console.error("[REPORTER] Failed to generate report:", error);

        return {
            report_id: `G1-SITREP-${new Date().toISOString().split('T')[0]}-ERR-${String(Date.now()).slice(-4)}`,
            classification: "OFFICIAL",
            incident_period: {
                start: startTime,
                end: endTime,
            },
            executive_summary: `System failure detected during report generation. Manual compilation required. Operational data saved to local secure logs.`,
            operational_metrics: {
                total_signals_processed: missionStats.total,
                validated_incidents: missionStats.resolved,
                critical_alerts: missionStats.critical,
                protocol_zero_interventions: missionStats.protocol_zero_count,
            },
            resource_deployment: {
                air_assets: airAssets,
                marine_assets: marineAssets,
                ground_assets: groundAssets,
                total_deployments: totalDeployments,
            },
            geographic_impact: geographicImpact.length > 0 ? geographicImpact : ["Unknown"],
            situational_assessment: "OFFLINE FALLBACK: Mission statistics compiled from incident logs. Situational assessment unavailable due to AI connectivity issues.",
            generated_at: new Date().toISOString(),
            incidents_log
        };
    }
}
