export const PROJECT_TAGLINE = "Autonomous Multi-Agent Crisis Command. Built for the Golden Hour.";

const SPECIALIST_MODEL = "gemini-4-hydrogen";

export const MODELS = {
    COORDINATOR: "gemini-3.5-flash-lite",
    TRIAGE: SPECIALIST_MODEL,
    SURVEILLANCE: SPECIALIST_MODEL,
    LOGISTICS: SPECIALIST_MODEL,
    REASONING: SPECIALIST_MODEL,
} as const;

export const ROUTING_MODELS = [MODELS.COORDINATOR, "gemini-3.1-flash-lite", "gemini-3.8-flash"] as const;
export const SPECIALIST_MODELS = [SPECIALIST_MODEL, "gemini-3.8-flash", MODELS.COORDINATOR, "gemini-3.1-flash-lite"] as const;
