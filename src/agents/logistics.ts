import "server-only";

import { generateGemini, GeminiExhaustedError, type GeminiRunOptions } from "@/lib/gemini-client";
import { type Incident } from "@/lib/types";
import { fallbackAssessment } from "@/lib/incident-fallback";


import { extractAndParseJSON } from "@/lib/gemini-utils";

// The Logistics Agent routes assets and checks for road closures using Grounding.
export async function manageLogistics(incident: Incident, onThought?: (thought: string) => void, options?: GeminiRunOptions): Promise<Partial<Incident>> {
    console.log(`[LOGISTICS] Routing assets for incident ${incident.id} at ${incident.location.address || incident.location.lat + "," + incident.location.lng}...`);

    // We only run logistics for high priority items in this demo flow

    // PROTOCOL ZERO: Safety Valve Check
    if (incident.requires_human_auth) {
        if (!incident.auth_status || incident.auth_status === "PENDING") {
            console.log(`[LOGISTICS] ⏸️ PAUSING for Human Authorization: ${incident.id}`);
            return {
                status: "TRIAGED", // Keep it active in the list, but effectively paused from final resolution
                reasoning_trace: "⚠️ PROTOCOL ZERO ACTIVE: High-stakes decision requires COMMANDER AUTHORIZATION. Holding for approval...",
                assigned_assets: ["AWAITING AUTH"]
            };
        } else if (incident.auth_status === "DENIED") {
            return {
                status: "RESOLVED",
                reasoning_trace: "🚫 ACTION DENIED by Commander. Aborting deployment.",
                assigned_assets: ["ABORTED"]
            };
        }
        // If APPROVED, we proceed to standard logic below...
    }

    // Hold the team named in the human decision even if the model recommends another one.
    const approvedTeam = incident.requires_human_auth && incident.auth_status === "APPROVED" ? incident.required_asset : undefined;
    const approvedAsset = approvedTeam === "AIR" ? "AIR-DELTA-01" : approvedTeam === "MARINE" ? "MARINE-DELTA-01" : approvedTeam === "GROUND" ? "GROUND-DELTA-01" : undefined;

    if (!process.env.GEMINI_API_KEY) {
        return {
            assigned_assets: approvedAsset ? [approvedAsset] : [],
            reasoning_trace: approvedAsset
                ? "Operator-approved team assigned for this exercise."
                : "Gemini unavailable. Logistics requires manual review.",
            verification_status: "UNVERIFIED",
        };
    }

    // Voice of God Override Logic
    // If this is a COMMAND incident, the goal is to "execute" the logistics update.
    let instruction = "";
    if (incident.type === "COMMAND") {
        if (incident.command_intent === "INVALID_COMMAND" || (incident.reasoning_trace || "").includes("INVALID_COMMAND")) {
            console.log("[LOGISTICS] Command marked INVALID. Requesting NO_ACTION.");
            return {
                assigned_assets: ["NO_ACTION"],
                reasoning_trace: "Command rejected by Coordinator as vague/invalid. No assets deployed.",
                status: "RESOLVED"
            };
        }

        instruction = `
        CRITICAL OVERRIDE: The Commander has issued a direct verbal order: "${incident.command_intent}".
        TASK:
        1. Acknowledge the order.
        2. Identify what assets need to be moved or rerouted.
        3. **STRICT ASSET ALLOW-LIST**:
           - You may ONLY deploy items from this list:
             ["Rescue Boat", "Helicopter", "Drone Swarm", "Patrol Car", "Medical Unit", "Fire Truck", "Ambulance", "Hazmat Team", "SYSTEM_UPDATE"].
           - If the user did not specify one, pick the most logical one or "SYSTEM_UPDATE".
           - DO NOT invent assets like "42 Oak Street" or sentences.
        4. If it's a general update, output "SYSTEM_UPDATE".
        `;
    } else {
        instruction = `
        Task:
        1. TEMPORAL VERIFICATION (CRITICAL):
           - Search for this specific incident code or description to see if it is a "Historical Event" (e.g. from 2024, 2025).
           - Compare any found dates with the CURRENT SYSTEM TIME provided below.
           - If the event appears to be from the past (> 24 hours ago), flag verification_status as "HISTORICAL".
           - If no external confirmation is found but it's a realistic localized signal, flag as "UNVERIFIED" but proceed with caution.
           - If confirmed as happening NOW, flag as "VERIFIED".

        2. Search for current road closures or flooding reports in this specific area using Google Search.
         3. DETERMINE the required asset type: 
            - **CRITICAL RULE**: If verification_status is "HISTORICAL" or "UNVERIFIED", DO NOT recommend high-value assets like "Marine Rescue" or "Blackhawk". Instead, recommend "Drone Surveillance" or "Police Patrol" for initial confirmation.
            - If VERIFIED: "AIR" (if inaccessible), "MARINE" (if flooded), or "GROUND" (if clear).
         4. Recommend the best specific vehicle based on verification status and accessibility.
         5. PRIORITY RE-EVALUATION:
            - If verification_status is "HISTORICAL", you MUST downgrade the incident priority to "LOW".
            - If "UNVERIFIED", preserve the incident priority. Missing search coverage does not reduce urgency.
            - Never allow a "HISTORICAL" event to remain "CRITICAL".
        `;
    }

    const systemInstruction = `
    You are a Logistics Coordinator for GUARDIAN ONE.

    ROLE:
    Your job is to route emergency assets (vehicles, boats, aircraft) to incidents based on:
    1. Incident Needs (e.g., Flood -> Boat, Fire -> Firetruck).
    2. Environmental Conditions (e.g., Blocked roads, Weather).
    3. Asset Availability.

    OUTPUT ADHERENCE:
    You must output a strictly valid JSON object.
    - recommended_asset: The best vehicle for the job (or "ALL UNITS" if command implies).
      * MUST be short noun phrase (e.g. "Rescue Boat").
      * NO SENTENCES. NO LOCATIONS.
    - required_asset_type: "AIR" | "MARINE" | "GROUND" | "General".
    - verification_status: "VERIFIED" | "UNVERIFIED" | "HISTORICAL".
    - priority: "LOW" | "MEDIUM" | "HIGH" | "CRITICAL" (Use this to downgrade if historical).
    - routing_notes: Explanation of the route, verification findings, and any hazards.
    - road_status: Summary of road conditions found using Grounding.

    `;

    const userPrompt = `
    CURRENT SYSTEM TIME: ${new Date().toLocaleString("en-US", { timeZone: "UTC" })} UTC
    
    INCIDENT DATA:
    ID: ${incident.id}
    Location: ${incident.location.address || "Unknown (Lat: " + incident.location.lat + ", Lng: " + incident.location.lng + ")"}
    Category: ${incident.category || "General Emergency"}
    Priority: ${incident.priority || "UNKNOWN"}
    Description/Context: ${incident.mission_context || "N/A"}
    
    SPECIAL INSTRUCTIONS:
    ${instruction}
    
    Determine the optimal logistics response and VERIFY the incident timeline.
    `;

    try {
        const generation = await generateGemini({
            contents: [{ text: userPrompt }],
            config: {
                systemInstruction: systemInstruction,
                tools: [{ googleSearch: {} }],
            },
        }, { agent: "Logistics", incidentId: incident.storage_id, ...options });
        const result = extractAndParseJSON(generation.text);
        if (result.routing_notes) onThought?.(result.routing_notes);
        const verification = generation.grounded && ["VERIFIED", "HISTORICAL"].includes(result.verification_status)
            ? result.verification_status : "UNVERIFIED";
        const assetKind = result.required_asset_type?.toUpperCase();
        return {
            model_id: generation.model_id,
            assigned_assets: approvedAsset ? [approvedAsset] : result.recommended_asset ? [result.recommended_asset] : [],
            required_asset: approvedTeam ?? (assetKind === "AIR" || assetKind === "MARINE" || assetKind === "GROUND"
                ? assetKind : incident.required_asset ?? "General"),
            reasoning_trace: incident.auth_status === "APPROVED"
                ? `[PROTOCOL ZERO SANCTIONED]: ACTION AUTHORIZED BY COMMANDER. ${result.routing_notes}`
                : incident.type === "COMMAND"
                    ? `COMMAND EXECUTED: ${result.routing_notes}`
                    : result.routing_notes,
            verification_status: verification,
            priority: verification === "HISTORICAL" ? "LOW" : incident.priority ?? result.priority,
        };

    } catch (error) {
        options?.signal?.throwIfAborted();
        return {
            ...(error instanceof GeminiExhaustedError ? fallbackAssessment(incident, error.codes) : {}),
            verification_status: "UNVERIFIED",
            assigned_assets: approvedAsset ? [approvedAsset] : incident.assigned_assets,
            reasoning_trace: error instanceof GeminiExhaustedError
                ? `Logistics fallback (${error.codes.join(", ")}). ${approvedAsset ? "Operator-approved team assigned." : "Review routing manually."}`
                : approvedAsset ? "Operator-approved team assigned. Check routing details manually." : "Gemini logistics unavailable. Assignment requires manual review.",
        };
    }
}
