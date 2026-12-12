import { after } from "next/server";
import { enrichIncident } from "@/lib/maps-grounding";
import { routeSignal } from "@/agents/coordinator";
import { manageLogistics } from "@/agents/logistics";
import { analyzeSurveillance } from "@/agents/surveillance";
import { triageIncident } from "@/agents/triage";
import { saveStreamAssessment } from "@/lib/demo-database";
import { GeminiExhaustedError, type GeminiAttempt } from "@/lib/gemini-client";
import { fallbackAssessment } from "@/lib/incident-fallback";
import { estimateCascade } from "@/lib/cascade-risk";
import { incidentConditions } from "@/lib/environment";
import { coordinateCell } from "@/lib/field-data";
import type { AnalysisPhase } from "@/lib/mission-progress";
import type { Incident } from "@/lib/types";
import { authorizeOperation } from "@/lib/supabase-server";

export const runtime = "nodejs";

export async function GET(request: Request) {
    const denied = await authorizeOperation(request);
    if (denied) return denied;
    return Response.json({ status: process.env.GEMINI_API_KEY ? "CONFIGURED" : "SIMULATION_MODE" });
}

export async function POST(request: Request) {
    const denied = await authorizeOperation(request);
    if (denied) return denied;
    const incident: Incident | null = await request.json().catch(() => null);
    if (!incident || typeof incident.raw_input !== "string" || typeof incident.id !== "string" ||
        !incident.location || typeof incident.location.lat !== "number" || typeof incident.location.lng !== "number") {
        return Response.json({ error: "Invalid incident." }, { status: 400 });
    }

    const encoder = new TextEncoder();
    const cancelled = new AbortController();
    const signal = AbortSignal.any([request.signal, cancelled.signal]);
    const groundingPolicy = { disabled: incident.skip_search_grounding === true };
    const startedAt = performance.now();
    const media = incident.type === "AUDIO" || incident.type === "VIDEO" ||
        /^(?:data:(?:audio|video)\/)|\.(?:mp3|wav|m4a|ogg|flac|mov|mp4|webm|avi)$/i.test(incident.raw_input);
    const incidentDeadline = startedAt + (media ? 44_000 : 26_000);
    let completed: Incident | undefined;
    const initialConditions = incidentConditions(incident);
    after(async () => { if (completed) await enrichIncident(completed); });
    const stream = new ReadableStream({
        async start(controller) {
            const emit = (event: object) => {
                if (!signal.aborted) controller.enqueue(encoder.encode(JSON.stringify(event) + "\n"));
            };
            const progress = (phase: AnalysisPhase) => emit({ type: "progress", phase });
            const thought = (content: string) => emit({ type: "thought", content: content + "\n" });
            const observe = (agent: string, deadlineAt = incidentDeadline) => ({
                signal,
                deadlineAt,
                groundingPolicy,
                onAttempt: (attempt: GeminiAttempt) => {
                    emit({ type: "model_attempt", agent, ...attempt });
                    if (!attempt.error_code) {
                        emit({ type: "agent_info", agent, model: attempt.model_id, model_id: attempt.model_id });
                    }
                },
            });

            async function finish(result: Partial<Incident>) {
                progress("outlook");
                const complete = { ...incident!, ...result };
                const sameLocation = coordinateCell(complete.location.lat, complete.location.lng) ===
                    coordinateCell(incident!.location.lat, incident!.location.lng);
                const conditions = await (sameLocation ? initialConditions : incidentConditions(complete));
                const estimate = estimateCascade(complete, conditions);
                if (!sameLocation || !result.cascade_risk_15m || !(conditions?.weather || conditions?.air)) Object.assign(result, estimate);
                signal.throwIfAborted();
                // Send the usable result even if the durable write is slow. The client also syncs its state.
                emit({ type: "result", data: result, model_id: result.model_id, analysis_mode: result.analysis_mode });
                try {
                    await saveStreamAssessment(incident!, result, signal);
                    completed = { ...complete, ...result };
                } catch {
                    if (!signal.aborted) console.warn("[DEMO] Streamed assessment could not be saved");
                }
            }

            try {
                progress("review");
                if (!process.env.GEMINI_API_KEY) {
                    await finish(fallbackAssessment(incident));
                    return;
                }
                thought("Coordinator: Routing the incident.");
                const routing = await routeSignal(incident, observe("Coordinator", startedAt + 9_500));
                if (routing.availabilityFailure) {
                    thought("Gemini capacity exhausted. Preparing a structured review from the original report.");
                    await finish({ ...fallbackAssessment(incident, routing.availabilityFailure.codes), coordinator_trace: routing.reasoning });
                    return;
                }

                const agent = routing.target_agent;
                thought(agent + ": Analyzing the incident.");
                let assessment = agent === "SURVEILLANCE"
                    ? await analyzeSurveillance(incident, thought, observe("Surveillance"))
                    : agent === "LOGISTICS"
                        ? await manageLogistics(incident, thought, observe("Logistics"))
                        : await triageIncident(incident, thought, observe("Triage"));

                if (agent !== "LOGISTICS" && !assessment.analysis_mode && assessment.requires_logistics) {
                    thought("Coordinator: Requesting logistics support.");
                    const logistics = await manageLogistics({ ...incident, ...assessment }, thought, observe("Logistics"));
                    const verification = logistics.analysis_mode || assessment.verification_status === "UNVERIFIED"
                        ? assessment.verification_status : logistics.verification_status ?? assessment.verification_status;
                    assessment = {
                        ...assessment,
                        ...logistics,
                        reasoning_trace: [assessment.reasoning_trace, logistics.reasoning_trace].filter(Boolean).join("\n\n"),
                        verification_status: verification,
                    };
                }

                await finish({
                    analysis_mode: "GEMINI",
                    analysis_error_codes: [],
                    ...assessment,
                    status: assessment.status ?? "TRIAGED",
                    model_id: assessment.model_id ?? (assessment.analysis_mode ? undefined : routing.model_id),
                    coordinator_trace: routing.reasoning,
                });
            } catch (error) {
                if (!signal.aborted) {
                    await finish(fallbackAssessment(incident, error instanceof GeminiExhaustedError ? error.codes : undefined));
                }
            } finally {
                if (!cancelled.signal.aborted) controller.close();
            }
        },
        cancel() {
            cancelled.abort();
        },
    });

    return new Response(stream, {
        headers: { "Content-Type": "application/x-ndjson", "Cache-Control": "no-store" },
    });
}
