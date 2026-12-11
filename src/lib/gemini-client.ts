import { GoogleGenAI, ThinkingLevel, type GenerateContentParameters, type Part } from "@google/genai";
import { setTimeout as delay } from "node:timers/promises";
import { GEMINI_MODELS } from "./constants";
import { serverDatabase } from "./demo-database";

const ai = new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY || "unconfigured-demo",
    httpOptions: { retryOptions: { attempts: 1 } },
});

const modelCooldownMs = 25_000;
const cooldownUntil = new Map<string, number>();
const textTimeoutMs = 9_000;
const mediaTimeoutMs = 22_000;

export interface GeminiAttempt {
    model_id: string;
    status: number | null;
    error_code: string | null;
    grounding: boolean;
    skipped?: "cooldown" | "deadline";
}

export interface GeminiOptions {
    agent: string;
    incidentId?: string;
    signal?: AbortSignal;
    onAttempt?: (attempt: GeminiAttempt) => void;
    groundingPolicy?: { disabled: boolean };
    deadlineAt?: number;
    tokenBudget?: number;
    tryNextOnUnsupportedTool?: boolean;
    quotaScope?: "maps";
}

export type GeminiRunOptions = Pick<GeminiOptions, "signal" | "onAttempt" | "groundingPolicy" | "deadlineAt">;

function diagnosticCode(attempt: GeminiAttempt) {
    if (attempt.error_code === "DEADLINE_EXCEEDED") return "DEADLINE_EXCEEDED";
    return attempt.status && attempt.status >= 400 ? String(attempt.status) : attempt.error_code ?? "UNKNOWN";
}

export class GeminiExhaustedError extends Error {
    readonly codes: string[];

    constructor(readonly attempts: GeminiAttempt[], readonly completedChain: boolean) {
        super("Gemini model chain unavailable");
        this.name = "GeminiExhaustedError";
        this.codes = [...new Set(attempts.map(diagnosticCode))];
    }
}

const errorCodes: Record<number, string> = {
    400: "INVALID_ARGUMENT", 401: "UNAUTHENTICATED", 403: "PERMISSION_DENIED", 404: "NOT_FOUND",
    408: "DEADLINE_EXCEEDED", 429: "RESOURCE_EXHAUSTED", 500: "INTERNAL",
    502: "BAD_GATEWAY", 503: "UNAVAILABLE", 504: "DEADLINE_EXCEEDED", 529: "OVERLOADED",
};

function describeFailure(error: unknown) {
    const details = error as { status?: number | string; message?: string; name?: string };
    const message = details?.message ?? "";
    const directStatus = Number(details?.status);
    const reported = Number.isInteger(directStatus) ? directStatus : Number(message.match(/"code"\s*:\s*(\d{3})/)?.[1]);
    const status = Number.isInteger(reported) && reported >= 400 && reported <= 599 ? reported : null;
    const code = details?.name === "TimeoutError" || /\bDEADLINE_EXCEEDED\b/.test(message) ? "DEADLINE_EXCEEDED"
        : status !== null ? errorCodes[status] ?? "REQUEST_FAILED"
        : "NETWORK_ERROR";
    const groundingError = (status === 400 || status === 403)
        && /grounding|grounded generation|google[ _-]?search|search tool|tools?.*(?:response|schema)|(?:response|schema).*tools?/i.test(message);
    return { status, code, groundingError };
}

function isAudioOrVideo(part: Part) {
    return /^(?:audio|video)\//i.test(part.inlineData?.mimeType ?? part.fileData?.mimeType ?? "");
}

function hasTimedMedia(contents: GenerateContentParameters["contents"]) {
    return (Array.isArray(contents) ? contents : [contents]).some(item => {
        if (typeof item !== "object" || !item) return false;
        if ("parts" in item) return item.parts?.some(isAudioOrVideo);
        return isAudioOrVideo(item as Part);
    });
}

async function recordAgentEvent(
    { agent, incidentId, signal }: GeminiOptions,
    eventType: string,
    summary: string,
    modelId?: string,
) {
    const db = incidentId ? serverDatabase() : null;
    if (!db || signal?.aborted) return;
    const timeout = AbortSignal.timeout(2500);
    try {
        const { error } = await db.from("agent_logs").insert({
            incident_id: incidentId, agent, event_type: eventType, model_id: modelId, summary: summary.slice(0, 1200),
        }).abortSignal(signal ? AbortSignal.any([signal, timeout]) : timeout);
        if (error && !signal?.aborted) console.warn("[GEMINI] Agent log could not be saved");
    } catch {
        console.warn("[GEMINI] Agent log could not be saved");
    }
}

async function generateWithDeadline(request: GenerateContentParameters, timeoutMs: number, parent?: AbortSignal) {
    const deadline = new AbortController();
    const signal = parent ? AbortSignal.any([parent, deadline.signal]) : deadline.signal;
    const timer = setTimeout(() => deadline.abort(new DOMException("Gemini attempt deadline exceeded", "TimeoutError")), timeoutMs);
    let rejectOnAbort: () => void = () => {};
    try {
        signal.throwIfAborted();
        const aborted = new Promise<never>((_, reject) => {
            rejectOnAbort = () => reject(signal.reason);
            signal.addEventListener("abort", rejectOnAbort, { once: true });
        });
        return await Promise.race([
            aborted,
            ai.models.generateContent({ ...request, config: { ...request.config, abortSignal: signal } }),
        ]);
    } catch (error) {
        if (deadline.signal.aborted) throw deadline.signal.reason;
        throw error;
    } finally {
        clearTimeout(timer);
        signal.removeEventListener("abort", rejectOnAbort);
    }
}

export async function generateGemini(request: Omit<GenerateContentParameters, "model">, options: GeminiOptions) {
    const config = request.config;
    const requestedTools = config?.tools;
    const nonSearchTools = requestedTools?.filter(tool => !("googleSearch" in tool));
    const tokenBudget = options.tokenBudget ?? 1400;
    const media = hasTimedMedia(request.contents);
    const timeout = media ? mediaTimeoutMs : textTimeoutMs;
    // Keep several fast fallback attempts possible without waiting a full timeout on every model.
    const deadlineAt = Math.min(options.deadlineAt ?? Infinity, performance.now() + (media ? 35_000 : 18_000));
    const attempts: GeminiAttempt[] = [];
    let removeSearch = false;
    let completedChain = true;

    function report(attempt: GeminiAttempt) {
        attempts.push(attempt);
        options.onAttempt?.(attempt);
    }

    chain: for (const modelId of GEMINI_MODELS) {
        let retried503 = false;
        const cooldownKey = options.quotaScope ? options.quotaScope + ":" + modelId : modelId;

        while (true) {
            options.signal?.throwIfAborted();
            if ((cooldownUntil.get(cooldownKey) ?? 0) > performance.now()) {
                report({ model_id: modelId, status: 429, error_code: "RESOURCE_EXHAUSTED", grounding: false, skipped: "cooldown" });
                break;
            }

            const remaining = Math.floor(deadlineAt - performance.now());
            if (remaining <= 0) {
                report({ model_id: modelId, status: null, error_code: "DEADLINE_EXCEEDED", grounding: false, skipped: "deadline" });
                completedChain = false;
                break chain;
            }

            const tools = removeSearch || options.groundingPolicy?.disabled ? nonSearchTools : requestedTools;
            const grounding = tools?.some(tool => "googleSearch" in tool) ?? false;
            const lite = modelId === "gemini-3.5-flash-lite" || modelId === "gemini-3.1-flash-lite";
            let response;
            try {
                response = await generateWithDeadline({
                    ...request,
                    model: modelId,
                    config: {
                        ...config,
                        tools,
                        maxOutputTokens: Math.min(config?.maxOutputTokens ?? tokenBudget, tokenBudget),
                        responseMimeType: config?.responseMimeType ?? (config?.responseSchema ? "application/json" : undefined),
                        thinkingConfig: { thinkingLevel: lite ? ThinkingLevel.MINIMAL : ThinkingLevel.LOW },
                    },
                }, Math.min(timeout, remaining), options.signal);
            } catch (error) {
                options.signal?.throwIfAborted();
                const { status, code, groundingError } = describeFailure(error);
                report({ model_id: modelId, status, error_code: code, grounding });

                if (status === 429) {
                    cooldownUntil.set(cooldownKey, performance.now() + modelCooldownMs);
                    if (grounding) {
                        removeSearch = true;
                        if (options.groundingPolicy) options.groundingPolicy.disabled = true;
                    }
                    break;
                }
                if (grounding && groundingError) {
                    removeSearch = true;
                    continue;
                }
                if (status === 503 && !retried503) {
                    const backoff = 350 + Math.floor(Math.random() * 300);
                    if (performance.now() + backoff < deadlineAt) {
                        retried503 = true;
                        await delay(backoff, undefined, { signal: options.signal });
                        continue;
                    }
                }
                if (options.tryNextOnUnsupportedTool && (status === 400 || status === 404)) break;
                if ([408, 500, 502, 503, 504, 529].includes(status ?? 0) ||
                    code === "DEADLINE_EXCEEDED" || code === "NETWORK_ERROR") break;
                throw new Error(`Gemini request failed (${code})`);
            }

            const text = response.text?.trim();
            const incomplete = response.candidates?.[0]?.finishReason === "MAX_TOKENS";
            if (!text || incomplete) {
                report({ model_id: modelId, status: 200, error_code: incomplete ? "MAX_TOKENS" : "EMPTY_RESPONSE", grounding });
                break;
            }
            options.onAttempt?.({ model_id: modelId, status: 200, error_code: null, grounding });
            await recordAgentEvent(options, "gemini_response", text, modelId);
            options.signal?.throwIfAborted();
            return {
                text,
                model_id: modelId,
                groundingMetadata: response.candidates?.[0]?.groundingMetadata,
                grounded: grounding && Boolean(response.candidates?.[0]?.groundingMetadata?.groundingChunks?.length),
            };
        }
    }

    const failure = new GeminiExhaustedError(attempts, completedChain);
    const summary = attempts.map(attempt => {
        const reason = diagnosticCode(attempt);
        const detail = attempt.error_code && attempt.error_code !== reason ? ` ${attempt.error_code}` : "";
        return `${attempt.model_id}: ${reason}${detail}${attempt.skipped ? ` (${attempt.skipped})` : ""}`;
    }).join("; ");
    const eventType = failure.codes.some(code => code === "429" || code === "503" || code === "DEADLINE_EXCEEDED")
        ? "RATE_LIMITED_FALLBACK" : "GEMINI_FALLBACK";
    await recordAgentEvent(options, eventType, `Fallback used. ${summary}`);
    options.signal?.throwIfAborted();
    throw failure;
}
