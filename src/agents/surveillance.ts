import "server-only";

import { generateGemini, GeminiExhaustedError, type GeminiRunOptions } from "@/lib/gemini-client";
import { type Incident } from "@/lib/types";
import { fallbackAssessment } from "@/lib/incident-fallback";
import { Type } from "@google/genai";
import fs from "fs";
import path from "path";
import { isSeedMedia } from "@/lib/seed-media";
import { extractAndParseJSON } from "@/lib/gemini-utils";
import { cascadeFields, cascadeInstruction, modelCascade, telemetryForModel } from "@/lib/cascade-risk";
import { incidentConditions } from "@/lib/environment";



// The Surveillance Agent analyzes drone footage (frames or videos) to assess damage.
export async function analyzeSurveillance(incident: Incident, onThought?: (thought: string) => void, options?: GeminiRunOptions): Promise<Partial<Incident>> {
    if (!process.env.GEMINI_API_KEY) {
        console.error("[SURVEILLANCE] GEMINI_API_KEY missing. Cannot proceed with Live Analysis.");
        return {
            flood_level: "Unknown",
            structural_damage: "Unknown",
            reasoning_trace: "System Offline: No AI API Key provided. Live analysis unavailable.",
            display_reasoning: ["System Offline", "API Key Missing", "Check Config"],
            category: "SYSTEM_OFFLINE",
            priority: "LOW",
            status: "TRIAGED"
        };
    }
    console.log(`[SURVEILLANCE] ========================================`);
    console.log(`[SURVEILLANCE] Analyzing drone footage for incident ${incident.id}...`);


    // Load the actual video/media file for analysis
    let mediaData = "";
    let mimeType = "video/mp4"; // Default

    if (isSeedMedia(incident.raw_input)) {
        const filePath = path.join(process.cwd(), "public", incident.raw_input);
        if (fs.existsSync(filePath)) {
            const fileExtension = path.extname(filePath).toLowerCase();
            const fileData = fs.readFileSync(filePath);
            mediaData = fileData.toString("base64");

            // Map extensions to MIME types
            if (fileExtension === ".mov") {
                mimeType = "video/mov";
            } else if (fileExtension === ".mp4") {
                mimeType = "video/mp4";
            } else if (fileExtension === ".jpg" || fileExtension === ".jpeg") {
                mimeType = "image/jpeg";
            } else if (fileExtension === ".png") {
                mimeType = "image/png";
            }

            console.log(`[SURVEILLANCE] Loaded media: ${filePath} (${(fileData.length / 1024 / 1024).toFixed(2)} MB)`);
        } else {
            console.error(`[SURVEILLANCE] File not found: ${filePath}`);
            throw new Error(`Video file not found at path: ${incident.raw_input}`);
        }
    } else {
        const media = /^data:((?:video|image)\/[\w.+-]+);base64,([\w+/=]+)$/.exec(incident.raw_input);
        if (!media) {
            return { status: "TRIAGED", priority: incident.priority ?? "MEDIUM", verification_status: "UNVERIFIED",
                reasoning_trace: "Video or image evidence unavailable. Manual review required." };
        }
        [, mimeType, mediaData] = media;
        if (mimeType === "video/quicktime") mimeType = "video/mov";
    }

    const systemInstruction = `
    You are an AI Surveillance Officer. You are analyzing a drone video stream or image feed.

    ANALYSIS TASKS:
    1. VISUAL FORENSICS (CRITICAL):
       - If coordinates are MISSING (0,0) or unknown, you MUST analyze the visual frame for LOCATION CLUES.
       - Look for: Street Signs, Landmarks, Business Names, License Plates, distinctive geography.
       - Use Google Search Grounding (if available) to find the final address after verification.
       - Output the inferred location in 'extracted_address', 'extracted_lat', 'extracted_lng'.
       - Set 'location_source' to "VISUAL_LANDMARK".
    
    2. Analyze the video frame/image for structural damage and flood levels.
    3. AUTHENTICITY CHECK: Look for visual indicators of re-circulated footage (e.g., date stamps in the past, mismatched weather, low-resolution artifacts).
    4. Determine the CATEGORY.
    5. Provide a REASONING TRACE.
    6. LOGISTICS HANDOFF: Decide if this incident requires physical asset deployment.

    7. DISPLAY REASONING (HUD BULLETS):
       - Generate exactly 3 short, telegraphic bullet points for tactical HUD display.
       - Each bullet: MAX 10 words. Military-style. No filler words.
       - Focus on: Damage assessment, threat level, recommended action.
       - Example:
         • "Structural collapse - 40% building integrity"
         • "2 civilians visible on rooftop"
         • "Flood level rising - EVAC priority"

    USER OVERRIDE PROTOCOL (CRITICAL):
    - If the "Description/Alert" input contains specific location instructions (e.g. "[USER CONTEXT]: Confirm location is X"), you MUST:
      1. Verify this claim using Visuals + Google Search.
      2. If verified, UPDATE 'extracted_address', 'extracted_lat', 'extracted_lng' to match the user's location.
      3. Set 'location_source' to "VISUAL_LANDMARK" (verified).
    
    PRIORITY RULES (STRICT):
    - If you suspect the footage is HISTORICAL or FAKE (mismatched metadata/visuals), set is_authentic = false and priority = LOW.
    - If unverified but plausible, set priority = MEDIUM and request "DRONE_VERIFICATION".
    - CRITICAL is reserved for verified, immediate threats found in authentic footage.
    `;

    const userPrompt = `
    TACTICAL CONTEXT:
    ID: ${incident.id}
    Location: ${incident.location.address}
    Description/Alert: ${incident.mission_context || "N/A"}
    Current conditions at supplied coordinates: ${telemetryForModel(await incidentConditions(incident))}
    
    Analyze the attached media feed.
    `;

    // RETRY WRAPPER
    try {
        const contents: any[] = [
            { text: userPrompt },
            {
                inlineData: {
                    mimeType: mimeType,
                    data: mediaData
                }
            }
        ];

        const generation = await generateGemini({
            contents: contents,
            config: {
                systemInstruction: systemInstruction + cascadeInstruction,
                responseMimeType: "application/json",
                responseSchema: {
                    type: Type.OBJECT,
                    properties: {
                        flood_level: { type: Type.STRING },
                        structural_damage: { type: Type.STRING },
                        people_count_estimate: { type: Type.NUMBER },
                        reasoning_trace: { type: Type.STRING },
                        display_reasoning: {
                            type: Type.ARRAY,
                            items: { type: Type.STRING },
                            description: "3 short telegraphic bullet points for HUD. Max 10 words each."
                        },
                        extracted_address: { type: Type.STRING, description: "Identified visual landmark address or null." },
                        extracted_lat: { type: Type.NUMBER },
                        extracted_lng: { type: Type.NUMBER },
                        category: { type: Type.STRING },
                        people_safety: { type: Type.STRING },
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
                        location_source: { type: Type.STRING, enum: ["VISUAL_LANDMARK", "UNKNOWN"] },
                        is_authentic: { type: Type.BOOLEAN },
                        priority: { type: Type.STRING, enum: ["LOW", "MEDIUM", "HIGH", "CRITICAL"] },
                        ...cascadeFields,
                    },
                    required: ["flood_level", "structural_damage", "reasoning_trace", "display_reasoning", "category", "requires_logistics",
                        "is_authentic", "priority", "cascade_risk_15m", "cascade_level"],
                },
                tools: [{ googleSearch: {} }]
            },
        }, { agent: "Surveillance", incidentId: incident.storage_id, ...options });
        const result = extractAndParseJSON(generation.text);
        if (result.reasoning_trace) onThought?.(result.reasoning_trace);

        // Primary source: AI determined priority
        let calculatedPriority = (result.priority || "LOW").toUpperCase();

        // Safety override: If AI flagged as fake, force LOW
        if (generation.grounded && result.is_authentic === false) {
            console.log(`[SURVEILLANCE] 🛡️ AUTHENTICITY CHECK FAILED. Downgrading to LOW.`);
            calculatedPriority = "LOW";
        }

        // Secondary verification: Human Factor
        if (!generation.grounded || result.is_authentic !== false) {
            const peopleCount = result.people_count_estimate || 0;
            const safety = (result.people_safety || "").toLowerCase();

            if (peopleCount > 0) {
                if (safety.includes("danger") || safety.includes("trapped") || safety.includes("injured") || safety.includes("critical")) {
                    calculatedPriority = "CRITICAL";
                } else if (calculatedPriority === "LOW") {
                    calculatedPriority = "MEDIUM";
                    result.requires_logistics = true;
                    result.suggested_asset_type = "RECON_DRONE";
                }
            }
        }

        console.log(`[SURVEILLANCE] Assigned Priority: ${calculatedPriority}`);
        console.log(`[SURVEILLANCE] ========================================`);

        const responseObj: Partial<Incident> = {
            ...modelCascade(result),
            model_id: generation.model_id,
            verification_status: generation.grounded && result.is_authentic === true ? "VERIFIED" : "UNVERIFIED",
            flood_level: result.flood_level,
            structural_damage: result.structural_damage,
            reasoning_trace: result.reasoning_trace,
            display_reasoning: result.display_reasoning || [], // HUD-ready bullet points
            category: result.category || "Surveillance Alert",
            priority: calculatedPriority as any,
            status: "TRIAGED",
            requires_logistics: result.requires_logistics,
            suggested_asset_type: result.suggested_asset_type,
            people_safety: result.people_safety,
            location_source: result.location_source
        };

        if (result.extracted_address && result.extracted_lat && result.extracted_lng) {
            console.log(`[SURVEILLANCE] 📍 VISUAL FORENSICS SUCCESS: Found ${result.extracted_address}`);
            responseObj.location = {
                lat: result.extracted_lat,
                lng: result.extracted_lng,
                address: result.extracted_address
            };
        }

        return responseObj;

    } catch (error) {
        options?.signal?.throwIfAborted();
        return fallbackAssessment(incident, error instanceof GeminiExhaustedError ? error.codes : undefined);
    }
}
