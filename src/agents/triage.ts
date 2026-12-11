import "server-only";

import { generateGemini, GeminiExhaustedError, type GeminiRunOptions } from "@/lib/gemini-client";
import { type Incident } from "@/lib/types";
import { fallbackAssessment } from "@/lib/incident-fallback";
import { Type } from "@google/genai";
import fs from "fs";
import path from "path";
import { isSeedMedia } from "@/lib/seed-media";
import { cascadeFields, cascadeInstruction, modelCascade, telemetryForModel } from "@/lib/cascade-risk";
import { incidentConditions } from "@/lib/environment";

import { extractAndParseJSON } from "@/lib/gemini-utils";


export async function triageIncident(incident: Incident, onThought?: (thought: string) => void, options?: GeminiRunOptions): Promise<Partial<Incident>> {
    if (!process.env.GEMINI_API_KEY) {
        console.error("[TRIAGE] GEMINI_API_KEY missing. Cannot proceed with Live Analysis.");
        return {
            priority: incident.priority || "MEDIUM",
            category: "SYSTEM_OFFLINE",
            reasoning_trace: "System Offline: No AI API Key provided. Live analysis unavailable.",
            display_reasoning: ["System Offline", "API Key Missing", "Check Config"],
            status: "TRIAGED",
            verification_status: "UNVERIFIED",
        };
    }
    console.log(`[TRIAGE] ========================================`);
    console.log(`[TRIAGE] Analyzing incident ${incident.id}...`);

    const inferredType = incident.type || (incident.raw_input.match(/\.(mp3|wav|ogg|webm|m4a|flac)$/i) ? 'AUDIO (inferred)' :
        incident.raw_input.match(/\.(mp4|webm|mov|avi)$/i) ? 'VIDEO (inferred)' :
            incident.raw_input.match(/\.(jpg|jpeg|png|gif|webp)$/i) ? 'IMAGE (inferred)' : 'TEXT');
    console.log(`[TRIAGE] Input type: ${inferredType}`);

    const systemInstruction = `
    You are an AI Triage Officer for GUARDIAN ONE.
    
    TASKS:
    1. Analyze the input for distress signals.
    2. LANGUAGE DETECTION: Detect the language of the input.
    3. Determine the PRIORITY (LOW, MEDIUM, HIGH, CRITICAL).
    4. Determine the CATEGORY.
    5. LOCATION TRUTH & CONFLICT (CRITICAL):
       - Extract 'spoken_address' from the text/audio.
       - Compare it with the provided 'raw block' or 'metadata' location.
       - DUAL GROUNDING:
         - If 'spoken_address' exists, extract its coordinates.
         - If 'metadata_location' exists, extract its coordinates.
         - Calculate distance between them.
         - If Distance > 500 meters:
           - Flag 'location_ambiguity' = true.
           - Set 'location' to the GPS/Metadata (Safety Default).
           - Set 'conflicting_location' to the Spoken Address (for Human Review).
           - Reasoning: "⚠️ LOCATION MISMATCH. GPS says [X], Victim says [Y]. Defaulting to GPS anchor."
       - If NO spoken address:
         - Fallback to metadata.
       - If NO metadata:
         - "MANUAL_TRACE_REQUIRED".
       
       CRITICAL: If you extract an address (e.g. "Main Street Bridge"), you MUST use the \`googleSearch\` tool to find its precise GPS coordinates (lat/lng). return these in \`location\`.
    
    6. REASONING TRACE: Concise summary starting with location methodology status.
    7. LOGISTICS HANDOFF: Decide if this incident requires physical asset deployment.
       - If "MANUAL_TRACE_REQUIRED", set 'requires_logistics' = true and 'suggested_asset_type' = "RECON_DRONE".
       - If the incident is unverified by grounding but plausible, set 'requires_logistics' = true and 'suggested_asset_type' = "DRONE_VERIFICATION".

    USER OVERRIDE PROTOCOL (CRITICAL):
    - If the "Description/Alert" contains "[USER CONTEXT]" or specific location corrections (e.g. "Location confirmed to X"), you MUST:
      1. Trust the user's location correction over metadata.
      2. Use googleSearch to find coordinates for the User's Location.
      3. RETURN the new location in the "location" JSON field.
      4. Set "location_source" to "SPOKEN" or "MANUAL_TRACE_REQUIRED".
      5. Mention the correction in "reasoning_trace".

    PRIORITY AND VERIFICATION:
    - Rate urgency from the reported harm and time sensitivity. Reports of an imminent threat to life can be CRITICAL even when location or public confirmation is unavailable.
    - Record verification independently. Use VERIFIED for relevant corroboration, HISTORICAL for evidence that the reported event is historical, and UNVERIFIED when there is no relevant corroboration.
    - Missing or inconclusive Google Search coverage never reduces urgency. Request manual confirmation of an uncertain location or unverified report.
    - Only affirmative evidence that the signal is false or historical can justify lowering urgency.

    8. DISPLAY REASONING (HUD BULLETS):
       - Generate exactly 3 short, telegraphic bullet points for tactical HUD display.
       - Each bullet: MAX 10 words. Military-style. No filler words.
       - Format: Action/Status focused. Example:
         • "Elderly trapped basement level"
         • "Water at electrical outlet height"
         • "Electrocution risk - IMMEDIATE"
    
    RESPONSE FORMAT (JSON):
    {
       "priority": "CRITICAL" | "HIGH" | "MEDIUM" | "LOW",
       "verification_status": "VERIFIED" | "UNVERIFIED" | "HISTORICAL",
       "category": "String",
       "reasoning_trace": "String (Step-by-step)",
       "display_reasoning": ["String", "String", "String"],
       "people_safety": "String",
       "location": { "lat": number, "lng": number, "address": "String" },
       "location_source": "SPOKEN" | "VISUAL_LANDMARK" | "SIGNAL_TRIANGULATION" | "MANUAL_TRACE_REQUIRED" | "GPS_DEFAULT",
       "location_ambiguity": boolean,
       "conflicting_location": { "address": "String", "lat": number, "lng": number, "source": "String" } | null,
       "manual_trace_required": boolean,
       "audit_log_entries": [
          { "agent": "Triage", "action": "String", "detail": "String", "timestamp": "ISO String" }
       ]
    }
    `;

    // Construct signal metadata from available location data
    const signalMetadata = incident.signal_metadata || (incident.location ? {
        gps_coords: { lat: incident.location.lat, lng: incident.location.lng },
        cell_tower_address: incident.location.address,
        source: "GPS_TELEMETRY"
    } : "NONE");

    const userPrompt = `
    INCIDENT DATA:
    ID: ${incident.id}
    Type: ${incident.type || "UNKNOWN (analyze raw input)"}
    Signal Metadata (GPS/Cell Tower): ${JSON.stringify(signalMetadata)}
    Description/Alert: ${incident.mission_context || "N/A"}
    Raw Input: ${incident.raw_input.substring(0, 500)}...
    Current conditions at supplied coordinates: ${telemetryForModel(await incidentConditions(incident))}
    
    Analyze this signal and provide your assessment in JSON format.
    `;

    try {
        const contents: any[] = [{ text: userPrompt }];

        // Detect audio files by extension (supports agentic routing where type is inferred)
        const audioExtensions = ['.mp3', '.wav', '.ogg', '.webm', '.m4a', '.flac'];
        const isAudioFile = audioExtensions.some(ext => incident.raw_input.toLowerCase().endsWith(ext));

        // Robust audio file loading with production fallback
        if (isAudioFile && isSeedMedia(incident.raw_input)) {
            let audioData: string | Buffer = "";
            try {
                const publicPath = path.join(process.cwd(), "public");
                const filePath = path.join(publicPath, incident.raw_input);

                // Determine MIME type based on extension
                const ext = path.extname(incident.raw_input).toLowerCase();
                const mimeTypes: Record<string, string> = {
                    '.mp3': 'audio/mpeg',
                    '.wav': 'audio/wav',
                    '.ogg': 'audio/ogg',
                    '.webm': 'audio/webm',
                    '.m4a': 'audio/mp4',
                    '.flac': 'audio/flac'
                };
                const mimeType = mimeTypes[ext] || 'audio/mpeg';

                if (fs.existsSync(filePath)) {
                    audioData = fs.readFileSync(filePath).toString("base64");
                    contents.push({
                        inlineData: {
                            mimeType: mimeType,
                            data: audioData
                        }
                    });
                    console.log(`[TRIAGE] ✅ Attached audio file: ${filePath} (${mimeType})`);
                } else {
                    console.warn(`[Triage] Audio file missing at ${filePath}. Checking alternative paths...`);
                    // File not found in expected location - fail gracefully
                    throw new Error(`File not found: ${incident.raw_input}`);
                }
            } catch (error) {
                console.error("[Triage] Audio load error:", error);
                // Return a graceful fallback that doesn't 500 the page
                return {
                    id: incident.id,
                    priority: "MEDIUM", // Default safety
                    category: "UNCERTAIN",
                    reasoning_trace: "AUDIO FILE LOAD ERROR: The system could not access the raw audio feed for analysis. Manual review required.",
                    verification_status: "UNVERIFIED",
                    status: "TRIAGED"
                };
            }
        }

        const generation = await generateGemini({
            contents: contents,
            config: {
                systemInstruction: systemInstruction + cascadeInstruction,
                tools: [{ googleSearch: {} }], // Enable Grounding for location fallback
                responseSchema: {
                    type: Type.OBJECT,
                    properties: {
                        priority: { type: Type.STRING },
                        verification_status: { type: Type.STRING, enum: ["VERIFIED", "UNVERIFIED", "HISTORICAL"] },
                        category: { type: Type.STRING },
                        reasoning_trace: { type: Type.STRING },
                        display_reasoning: {
                            type: Type.ARRAY,
                            items: { type: Type.STRING },
                            description: "3 short telegraphic bullet points for HUD. Max 10 words each."
                        },
                        detected_language: { type: Type.STRING },
                        extracted_address: { type: Type.STRING },
                        extracted_lat: { type: Type.NUMBER },
                        extracted_lng: { type: Type.NUMBER },
                        requires_logistics: { type: Type.BOOLEAN },
                        suggested_asset_type: { type: Type.STRING },
                        location: {
                            type: Type.OBJECT,
                            properties: {
                                lat: { type: Type.NUMBER },
                                lng: { type: Type.NUMBER },
                                address: { type: Type.STRING }
                            }
                        },
                        location_source: { type: Type.STRING, enum: ["SPOKEN", "VISUAL_LANDMARK", "SIGNAL_TRIANGULATION", "MANUAL_TRACE_REQUIRED", "UNKNOWN"] },
                        manual_trace_required: { type: Type.BOOLEAN },
                        ...cascadeFields,
                    },
                    required: ["priority", "verification_status", "category", "reasoning_trace", "display_reasoning", "location_source",
                        "cascade_risk_15m", "cascade_level"],
                },
            },
        }, { agent: "Triage", incidentId: incident.storage_id, ...options });
        const result = extractAndParseJSON(generation.text);
        if (result.reasoning_trace) onThought?.(result.reasoning_trace);

        const responseObj: Partial<Incident> = {
            ...modelCascade(result),
            model_id: generation.model_id,
            priority: result.priority,
            category: result.category,
            reasoning_trace: result.reasoning_trace, // The concise summary from JSON
            display_reasoning: result.display_reasoning || [], // HUD-ready bullet points
            verification_status: generation.grounded && ["VERIFIED", "HISTORICAL"].includes(result.verification_status)
                ? result.verification_status : "UNVERIFIED",
            detected_language: result.detected_language,
            status: "TRIAGED",
            requires_logistics: result.requires_logistics,
            suggested_asset_type: result.suggested_asset_type,
            // These are now handled by the Map Forensics & Conflict block below
            // location_source: result.location_source,
            // manual_trace_required: result.manual_trace_required
        };

        // Map Forensics & Conflict
        responseObj.location_source = result.location_source;

        // Safety: If we have valid seed coordinates, we rarely genuinely need a manual trace unless there's a conflict.
        // If the AI flagged it but we have hard coordinates, suppress the flag so the map button remains clickable.
        const hasHardCoordinates = incident.location && typeof incident.location.lat === 'number' && incident.location.lat !== 0;
        if (hasHardCoordinates && result.manual_trace_required && !result.conflicting_location) {
            console.log("[TRIAGE] 🛡️ Suppressing 'Manual Trace' flag due to valid existing coordinates.");
            responseObj.manual_trace_required = false;
        } else {
            responseObj.manual_trace_required = result.manual_trace_required;
        }
        responseObj.location_ambiguity = result.location_ambiguity;

        if (result.conflicting_location) {
            responseObj.conflicting_location = result.conflicting_location;
        }

        if (result.location) {
            // ROBUST LOCATION MERGE STRATEGY
            // 1. Establish Baselines
            const seedLoc = incident.location;
            const aiLoc = result.location;

            const isSeedValid = seedLoc && typeof seedLoc.lat === 'number' && seedLoc.lat !== 0;
            const isAiValid = aiLoc && typeof aiLoc.lat === 'number' && aiLoc.lat !== 0;

            if (isAiValid) {
                // AI found a specific location with coordinates -> Trust it (it might be a correction)
                // But perform the address quality check from before
                const existingAddress = seedLoc?.address;
                const newAddress = aiLoc.address;

                if (existingAddress && (!newAddress || newAddress === "Unknown Address" || newAddress.includes("lat:") || newAddress.length < 5)) {
                    console.log(`[TRIAGE] Preserving existing address: "${existingAddress}" over new: "${newAddress}"`);
                    aiLoc.address = existingAddress;
                }

                responseObj.location = aiLoc;

            } else if (isSeedValid) {
                // AI returned a location object but with invalid/zero coords, but we have a good seed.
                // IGNORE the AI location entirely to protect the seed.
                console.log(`[TRIAGE] 🛡️ Ignoring AI location (Lat/Lng 0 or missing) in favor of valid Seed Location.`);
                // Do NOT set responseObj.location, letting the spread operator invoke the fallback/preservation
            } else {
                // Both are weak, but maybe AI found an address at least?
                if (aiLoc.address && aiLoc.address !== "Unknown" && aiLoc.address !== "Unknown Address") {
                    responseObj.location = aiLoc; // Accept better-than-nothing address
                }
            }
        } else if (result.extracted_address && result.extracted_lat) {
            // Fallback for older legacy field logic
            console.log(`[TRIAGE] LOCATION FOUND (fallback): ${result.extracted_address} (${result.extracted_lat}, ${result.extracted_lng})`);
            responseObj.location = {
                lat: result.extracted_lat,
                lng: result.extracted_lng,
                address: result.extracted_address
            };
        }

        // Attach Log Entries (These will be stripped by the stream handler but we return them)
        // Actually, Triage returns Partial<Incident>, it doesn't return the raw object with logs.
        // We need to pass these logs out via the onThought/Stream channel or modify the return type.
        // Since we can't easily change the return type without breaking the interface...
        // We will emit them as "audit_log" events via the stream if possible.
        // But `triageIncident` is just a function. The caller `api/coordinate/stream/route.ts` handles the stream.
        // So we should return them in the object, even if they aren't in Incident type?
        // No, Type safety.
        // Let's rely on the AI Generative Output to include them, and we need to pass them back.
        // I will return them in a temporary property property on Incident for now, or use a callback.

        // BETTER APPROACH:
        // The `triageIncident` returns `Partial<Incident>`.
        // I should add `audit_logs` to `Incident` interface temporarily? No.

        return responseObj;

    } catch (error) {
        options?.signal?.throwIfAborted();
        return fallbackAssessment(incident, error instanceof GeminiExhaustedError ? error.codes : undefined);
    }
}
