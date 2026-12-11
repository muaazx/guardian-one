import { GoogleGenAI, ThinkingLevel, type GenerateContentParameters } from "@google/genai";
import { setTimeout as delay } from "node:timers/promises";
import { GEMINI_MODELS } from "./constants";
import { serverDatabase } from "./demo-database";

const ai = new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY || "unconfigured-demo",
    httpOptions: { retryOptions: { attempts: 1 } },
});

export interface GeminiAttempt {
    model_id: string;
    status: number | null;
    error_code: string | null;
    grounding: boolean;
}

export interface GeminiOptions {
    agent: string;
    incidentId?: string;
    signal?: AbortSignal;
    onAttempt?: (attempt: GeminiAttempt) => void;
    groundingPolicy?: { disabled: boolean };
    tokenBudget?: number;
}

export type GeminiRunOptions = Pick<GeminiOptions, "signal" | "onAttempt" | "groundingPolicy">;

const errorCodes: Record<number, string> = {
    400: "INVALID_ARGUMENT", 401: "UNAUTHENTICATED", 403: "PERMISSION_DENIED", 404: "NOT_FOUND",
    408: "DEADLINE_EXCEEDED", 429: "RESOURCE_EXHAUSTED", 500: "INTERNAL",
    502: "BAD_GATEWAY", 503: "UNAVAILABLE", 504: "DEADLINE_EXCEEDED", 529: "OVERLOADED",
};

function describeFailure(error: unknown, timedOut: boolean) {
    const details = error as { status?: number; message?: string; name?: string };
    const message = details?.message ?? "";
    const reported = typeof details?.status === "number" ? details.status : Number(message.match(/"code"\s*:\s*(\d{3})/)?.[1]);
    const status = Number.isInteger(reported) ? reported : null;
    const code = timedOut || details?.name === "TimeoutError" ? "DEADLINE_EXCEEDED"
        : status !== null ? errorCodes[status] ?? "REQUEST_FAILED"
        : "NETWORK_ERROR";
    const groundingError = (status === 400 || status === 403 || status === 429)
        && /grounding|grounded generation|google[ _-]?search|search tool|tools?.*(?:response|schema)|(?:response|schema).*tools?/i.test(message);
    return { status, code, groundingError };
}

async function recordGeneration({ agent, incidentId }: GeminiOptions, modelId: string, text: string) {
    const db = incidentId ? serverDatabase() : null;
    if (!db) return;
    try {
        const { error } = await db.from("agent_logs").insert({
            incident_id: incidentId,
            agent,
            event_type: "gemini_response",
            model_id: modelId,
            summary: text.slice(0, 1200),
        });
        if (error) console.warn("[GEMINI] Could not save agent log", error.code);
    } catch {
        console.warn("[GEMINI] Could not save agent log");
    }
}

export async function generateGemini(request: Omit<GenerateContentParameters, "model">, options: GeminiOptions) {
    const tokenBudget = options.tokenBudget ?? 1400;
    const config = request.config;
    let tools = options.groundingPolicy?.disabled ? config?.tools?.filter(tool => !("googleSearch" in tool)) : config?.tools;
    let grounding = tools?.some(tool => "googleSearch" in tool) ?? false;

    for (const modelId of GEMINI_MODELS) {
        let retried503 = false;
        while (true) {
            options.signal?.throwIfAborted();
            const deadline = AbortSignal.timeout(9_000);
            const abortSignal = options.signal ? AbortSignal.any([options.signal, deadline]) : deadline;
            const lite = modelId === "gemini-3.5-flash-lite" || modelId === "gemini-3.1-flash-lite";
            let response;
            try {
                response = await ai.models.generateContent({
                    ...request,
                    model: modelId,
                    config: {
                        ...config,
                        tools,
                        abortSignal,
                        maxOutputTokens: Math.min(config?.maxOutputTokens ?? tokenBudget, tokenBudget),
                        responseMimeType: config?.responseMimeType ?? (config?.responseSchema ? "application/json" : undefined),
                        thinkingConfig: { thinkingLevel: lite ? ThinkingLevel.MINIMAL : ThinkingLevel.LOW },
                    },
                });
            } catch (error) {
                options.signal?.throwIfAborted();
                const failure = describeFailure(error, deadline.aborted);
                const attempt = { model_id: modelId, status: failure.status, error_code: failure.code, grounding };
                options.onAttempt?.(attempt);
                console.info("[GEMINI] Attempt", options.agent, attempt);

                if (grounding && (failure.groundingError || failure.status === 429)) {
                    if (failure.status === 429 && options.groundingPolicy) options.groundingPolicy.disabled = true;
                    tools = tools?.filter(tool => !("googleSearch" in tool));
                    grounding = false;
                    if (failure.groundingError || modelId === GEMINI_MODELS.at(-1)) continue;
                    // A generic 429 cannot distinguish generation quota from Search quota.
                    break;
                }
                if (failure.status === 503 && !retried503) {
                    retried503 = true;
                    await delay(1000 + Math.floor(Math.random() * 1000), undefined, { signal: options.signal });
                    continue;
                }
                if ([408, 429, 500, 502, 503, 504, 529].includes(failure.status ?? 0)
                    || failure.code === "DEADLINE_EXCEEDED" || failure.code === "NETWORK_ERROR") break;
                throw new Error(`Gemini request failed (${failure.code})`);
            }

            const text = response.text?.trim();
            const incomplete = response.candidates?.[0]?.finishReason === "MAX_TOKENS";
            if (!text || incomplete) {
                options.onAttempt?.({ model_id: modelId, status: 200, error_code: incomplete ? "MAX_TOKENS" : "EMPTY_RESPONSE", grounding });
                break;
            }
            options.onAttempt?.({ model_id: modelId, status: 200, error_code: null, grounding });
            await recordGeneration(options, modelId, text);
            return {
                text,
                model_id: modelId,
                grounded: grounding && Boolean(response.candidates?.[0]?.groundingMetadata?.groundingChunks?.length),
            };
        }
    }
    throw new Error("Gemini models unavailable for this request");
}
