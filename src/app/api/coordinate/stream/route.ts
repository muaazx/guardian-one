import { routeSignal } from "@/agents/coordinator";
import { manageLogistics } from "@/agents/logistics";
import { analyzeSurveillance } from "@/agents/surveillance";
import { triageIncident } from "@/agents/triage";
import { saveStreamAssessment } from "@/lib/demo-database";
import type { GeminiAttempt } from "@/lib/gemini-client";
import type { Incident } from "@/lib/types";
import { authorizeOperation } from "@/lib/supabase-server";

export const runtime = "nodejs";

function manualTriage(incident: Incident): Partial<Incident> {
    return {
        priority: incident.priority ?? "MEDIUM",
        verification_status: "UNVERIFIED",
        reasoning_trace: "Gemini analysis unavailable. Signal queued for manual review.",
    };
}

export async function GET(request: Request) {
    const denied = await authorizeOperation(request);
    if (denied) return denied;
    return Response.json({ status: process.env.GEMINI_API_KEY ? "CONFIGURED" : "SIMULATION_MODE" });
}

export async function POST(request: Request) {
    const denied = await authorizeOperation(request);
    if (denied) return denied;
    const incident: Incident | null = await request.json().catch(() => null);
    if (!incident || typeof incident.raw_input !== "string" || typeof incident.id !== "string") {
        return Response.json({ error: "Invalid incident." }, { status: 400 });
    }

    const encoder = new TextEncoder();
    const groundingPolicy = { disabled: incident.skip_search_grounding === true };
    const stream = new ReadableStream({
        async start(controller) {
            const emit = (event: object) => {
                if (!request.signal.aborted) controller.enqueue(encoder.encode(JSON.stringify(event) + "\n"));
            };
            const thought = (content: string) => emit({ type: "thought", content });
            const observe = (agent: string) => ({
                signal: request.signal,
                groundingPolicy,
                onAttempt: (attempt: GeminiAttempt) => {
                    emit({ type: "model_attempt", agent, ...attempt });
                    if (!attempt.error_code) {
                        emit({ type: "agent_info", agent, model: attempt.model_id, model_id: attempt.model_id });
                    }
                },
            });

            try {
                if (!process.env.GEMINI_API_KEY) {
                    emit({ type: "result", data: manualTriage(incident) });
                    return;
                }
                thought("Coordinator: Routing the incident.");
                const routing = await routeSignal(incident, observe("Coordinator"));
                const agent = routing.target_agent;
                thought(agent + ": Analyzing the incident.");
                let assessment = agent === "SURVEILLANCE"
                    ? await analyzeSurveillance(incident, thought, observe("Surveillance"))
                    : agent === "LOGISTICS"
                        ? await manageLogistics(incident, thought, observe("Logistics"))
                        : await triageIncident(incident, thought, observe("Triage"));

                if (agent !== "LOGISTICS" && assessment.requires_logistics) {
                    thought("Coordinator: Requesting logistics support.");
                    const logistics = await manageLogistics({ ...incident, ...assessment }, thought, observe("Logistics"));
                    const verification = assessment.verification_status === "UNVERIFIED"
                        ? "UNVERIFIED" : logistics.verification_status ?? assessment.verification_status;
                    assessment = {
                        ...assessment,
                        ...logistics,
                        reasoning_trace: [assessment.reasoning_trace, logistics.reasoning_trace].filter(Boolean).join("\n\n"),
                        verification_status: verification,
                    };
                }

                const result: Partial<Incident> = {
                    ...assessment,
                    status: assessment.status ?? "TRIAGED",
                    model_id: assessment.model_id ?? routing.model_id,
                    coordinator_trace: routing.reasoning,
                };
                request.signal.throwIfAborted();
                await saveStreamAssessment(incident, result);
                emit({ type: "result", data: result, model_id: result.model_id });
            } catch {
                if (!request.signal.aborted) {
                    console.warn("[COORDINATOR] Stream could not finish analysis");
                    emit({ type: "result", data: manualTriage(incident) });
                }
            } finally {
                try { controller.close(); } catch { /* Client disconnected. */ }
            }
        },
    });

    return new Response(stream, {
        headers: { "Content-Type": "application/x-ndjson", "Cache-Control": "no-store" },
    });
}
