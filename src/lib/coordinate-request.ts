import { useSimulationStore } from "./store";

export async function requestOperation<Result>(operation: "override" | "dispatch" | "report", body: object): Promise<Result> {
    const response = await fetch(`/api/coordinate/${operation}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
    });
    if (response.status === 401) window.location.assign("/login");
    if (!response.ok) throw new Error("The requested operation could not complete.");
    const result = await response.json();
    if (result?.skip_search_grounding === true) useSimulationStore.getState().disableSearchGrounding();
    return result;
}
