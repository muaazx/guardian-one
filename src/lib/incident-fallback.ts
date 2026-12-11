import type { Incident } from "./types";

const availabilityCodes = new Set(["429", "503", "DEADLINE_EXCEEDED"]);

export function fallbackAssessment(incident: Incident, errors: string[] = []): Partial<Incident> {
    const source = (incident.transcript_context || incident.mission_context || incident.raw_input || "").trim();
    const text = /^(?:data:|https?:\/\/|\/SeedData\/)/i.test(source) ? "" : source.replace(/\s+/g, " ").slice(0, 240);
    const visual = incident.type === "VIDEO" || incident.type === "IMAGE" || /\.(?:mov|mp4|avi|png|jpe?g)$/i.test(incident.raw_input);
    const audio = incident.type === "AUDIO" || /\.(?:mp3|wav|m4a)$/i.test(incident.raw_input);
    const sourceLabel = visual ? "Visual evidence" : audio ? "Audio report" : "Reported signal";

    const priority = incident.priority ?? (/\b(?:trapped|unconscious|not breathing|life[- ]threatening)\b/i.test(text)
        ? "CRITICAL"
        : incident.requires_human_auth || visual || audio || /\b(?:flood\w*|fire|injur\w*|breach\w*)\b/i.test(text)
            ? "HIGH" : "MEDIUM");
    const requiredAsset = incident.required_asset ?? (/\b(?:rescue boat|water rescue)\b/i.test(text) ? "MARINE"
        : /\b(?:helicopter|airlift)\b/i.test(text) ? "AIR"
        : /\b(?:ambulance|ground team|fire truck)\b/i.test(text) ? "GROUND" : "General");
    const analysisMode = errors.some(code => availabilityCodes.has(code)) ? "RATE_LIMITED_FALLBACK" : "MANUAL_REVIEW";
    const location = incident.location;
    const place = location?.address || (location?.lat || location?.lng ? `${location.lat}, ${location.lng}` : "");
    const review = analysisMode === "RATE_LIMITED_FALLBACK"
        ? "Gemini is busy. Using the original report for manual review."
        : "Manual review is needed. The original report has been retained.";
    const display_reasoning = [
        review,
        text ? `${sourceLabel}: ${text}` : `${sourceLabel} retained for operator playback.`,
        place ? `Reported location: ${place}` : "Location needs confirmation.",
    ];
    if (incident.requires_human_auth && incident.auth_status !== "APPROVED" && incident.auth_status !== "DENIED") {
        display_reasoning.push("Dispatch remains on hold for operator approval.");
    }

    return {
        status: "TRIAGED",
        analysis_mode: analysisMode,
        analysis_error_codes: errors,
        category: incident.category || sourceLabel,
        priority,
        verification_status: "UNVERIFIED",
        location,
        required_asset: requiredAsset,
        requires_human_auth: incident.requires_human_auth,
        display_reasoning,
        reasoning_trace: [analysisMode + (errors.length ? ` (${errors.join(", ")})` : ""), ...display_reasoning].join("\n"),
    };
}
