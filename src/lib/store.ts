import type { MissionPhase } from "./mission-progress";
import { humanize, isCommandRecord } from "./humanize";
import type { CommandActivity, VoiceReply } from "./voice-command";
import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import { type Incident, type MissionReport, type AgentAuditLog } from "./types";
import { sharedDemoEnabled, writeDemo } from "./demo-sync";

interface SimulationState {
    time: number;
    isPlaying: boolean;
    skipSearchGrounding: boolean;
    disableSearchGrounding: () => void;
    incidents: Incident[];
    logs: string[];
    agentAuditLogs: AgentAuditLog[]; // New: Detailed Audit Trail

    setTime: (time: number) => void;
    incrementTime: () => void;
    setIsPlaying: (isPlaying: boolean) => void;
    pauseSimulation: () => void;
    addIncident: (incident: Incident) => void;
    updateIncident: (id: string, updates: Partial<Incident>) => void;
    addLog: (log: string) => void;
    addAgentAuditLog: (log: AgentAuditLog, incidentId?: string) => void;
    isMockMode: boolean;
    setIsMockMode: (isMockMode: boolean) => void;
    focusedIncidentId: string | null;
    setFocusedIncidentId: (id: string | null) => void;
    mapView: { incidentId: string | null };
    showGlobalMap: () => void;
    incomingAlert: { id: string; source: "simulation" | "sos"; receivedAt: number } | null;
    receiveSOS: (id: string) => void;
    missionProgress: { id: string; phase: MissionPhase } | null;
    advanceMission: (id: string, phase: MissionPhase) => void;
    notification: { message: string, type: "error" | "success" | "info" } | null;
    showNotification: (message: string, type?: "error" | "success" | "info") => void;
    report: MissionReport | null;
    setReport: (report: MissionReport | null) => void;
    isMissionComplete: boolean;
    setIsMissionComplete: (complete: boolean) => void;

    isReportOpen: boolean;
    setIsReportOpen: (isOpen: boolean) => void;

    pendingDispatchCount: number;
    isGeneratingReport: boolean;
    setIsGeneratingReport: (isGenerating: boolean) => void;

    activeAgent: string | null;
    setActiveAgent: (agent: string | null) => void;
    activeModel: string | null;
    setActiveModel: (model: string | null) => void;

    // Voice Processing State
    voiceReply: VoiceReply | null;
    setVoiceReply: (reply: VoiceReply, source: CommandActivity["source"]) => void;
    dismissVoiceReply: () => void;
    commandActivity: CommandActivity[];
    isVoiceProcessing: boolean;
    setIsVoiceProcessing: (isProcessing: boolean) => void;

    activeAbortController: AbortController | null;
    setActiveAbortController: (controller: AbortController | null) => void;

    // Spotlight Protocol: Parallel processing state
    spotlightId: string | null;
    setSpotlightId: (id: string | null) => void;
    processingBatch: string[];
    setProcessingBatch: (ids: string[]) => void;

    // Reset function to clear state
    resetSimulation: () => void;
}

// Initial State for resets
const initialState = {
    time: 0,
    isPlaying: false,
    skipSearchGrounding: false,
    incidents: [] as Incident[],
    logs: [] as string[],
    isMockMode: false,
    focusedIncidentId: null,
    mapView: { incidentId: null as string | null },
    incomingAlert: null as SimulationState["incomingAlert"],
    notification: null,
    report: null,
    isMissionComplete: false,
    isReportOpen: false,
    pendingDispatchCount: 0,
    isGeneratingReport: false,
    missionProgress: null as SimulationState["missionProgress"],
    agentAuditLogs: [] as AgentAuditLog[],
    activeAgent: null,
    activeModel: null,
    voiceReply: null,
    commandActivity: [] as CommandActivity[],
    isVoiceProcessing: false,
    activeAbortController: null,
    spotlightId: null,
    processingBatch: [] as string[],
};

const cacheName = "guardian-one-simulation-store";

export const useSimulationStore = create<SimulationState>()(
    persist(
        (set, get) => ({
            ...initialState,
            agentAuditLogs: initialState.agentAuditLogs,

            setTime: (time) => set({ time }),
            disableSearchGrounding: () => set({ skipSearchGrounding: true }),
            incrementTime: () => set((state) => ({ time: state.time + 1 })),
            setIsPlaying: (isPlaying) => set((state) => {
                // When STOPPING the simulation, abort all active processing
                if (!isPlaying && state.isPlaying) {
                    // Abort the active hero fetch if running
                    if (state.activeAbortController) {
                        state.activeAbortController.abort();
                    }
                    // Reset all transient processing state
                    return {
                        isPlaying: false,
                        activeAbortController: null,
                        activeAgent: null,
                        activeModel: null,
                        spotlightId: null,
                        mapView: { incidentId: null },
                        processingBatch: [],
                        isVoiceProcessing: false,
                    };
                }
                if (isPlaying && !state.isPlaying) {
                    const queued = state.incidents.find(incident => incident.status === "PENDING" && !isCommandRecord(incident));
                    return {
                        isPlaying, mapView: { incidentId: state.focusedIncidentId },
                        missionProgress: queued ? { id: queued.id, phase: "signal" } : null,
                    };
                }
                return { isPlaying };
            }),

            pauseSimulation: () => {
                const state = get();
                if (!state.isPlaying) return;
                for (const incident of state.incidents) {
                    if (!isCommandRecord(incident) && incident.status === "ANALYZING") state.updateIncident(incident.id, { status: "PENDING" });
                }
                state.setIsPlaying(false);
            },

            addIncident: (incident) => {
                if (get().incidents.some(existing => existing.id === incident.id)) return;
                const record = sharedDemoEnabled ? { ...incident, storage_id: crypto.randomUUID() } : incident;
                set(state => ({
                    incidents: [...state.incidents, record],
                    logs: [...state.logs, `[${state.time}s] New Signal: ${record.id}`],
                    missionProgress: record.status === "PENDING" && !state.spotlightId ? { id: record.id, phase: "signal" } : state.missionProgress,
                }));
                writeDemo({ action: "insert", incident: record }, () => {
                    get().showNotification("Could not save the report. Try again shortly.", "error");
                });
            },

            updateIncident: (id, updates) => {
                const current = get().incidents.find(incident => incident.id === id);
                if (!current) return;
                const storageId = current.storage_id;
                set(state => ({
                    incidents: state.incidents.map(incident =>
                        incident.id === id ? { ...incident, ...updates, id, storage_id: storageId } : incident
                    ),
                }));
                if (storageId) {
                    writeDemo({ action: "update", id: storageId, updates }, () => {
                        get().showNotification("Could not save the update. Check your connection and try again.", "error");
                    });
                }
            },

            addLog: (log) => set((state) => ({ logs: [...state.logs, log] })),

            addAgentAuditLog: (log, incidentId) => {
                set(state => ({ agentAuditLogs: [...state.agentAuditLogs, log] }));
                const storageId = get().incidents.find(incident => incident.id === incidentId)?.storage_id;
                if (storageId) {
                    writeDemo({ action: "log", id: storageId, log }, () => {
                        get().showNotification("Could not save the latest review update.", "error");
                    });
                }
            },

            setIsMockMode: (isMockMode) => set({ isMockMode }),

            setFocusedIncidentId: (focusedIncidentId) => set(state => ({
                focusedIncidentId,
                mapView: focusedIncidentId ? { incidentId: focusedIncidentId } : state.mapView,
            })),
            showGlobalMap: () => set({ mapView: { incidentId: null } }),
            receiveSOS: id => set(state => ({
                focusedIncidentId: id, mapView: { incidentId: id }, incomingAlert: { id, source: "sos", receivedAt: Date.now() },
                missionProgress: state.spotlightId ? state.missionProgress : { id, phase: "response" },
            })),
            advanceMission: (id, phase) => set(state =>
                (state.spotlightId !== id || (state.missionProgress?.id === id && state.missionProgress.phase === phase))
                    ? state : { missionProgress: { id, phase } }),

            showNotification: (message, type = "info") => {
                set({ notification: { message, type } });
                setTimeout(() => set({ notification: null }), 5000);
            },

            setReport: (report) => set({ report }),

            setIsMissionComplete: (isMissionComplete) => set({ isMissionComplete }),

            setIsReportOpen: (isReportOpen) => set({ isReportOpen }),

            setIsGeneratingReport: (isGeneratingReport) => set({ isGeneratingReport }),

            setActiveAgent: (activeAgent) => set({ activeAgent }),
            setActiveModel: (activeModel) => set({ activeModel }),
            setVoiceReply: (voiceReply, source) => set(state => ({
                voiceReply,
                commandActivity: [{
                    id: crypto.randomUUID(), timestamp: new Date().toISOString(), source,
                    label: humanize(voiceReply.action, "Command received"),
                }, ...state.commandActivity].slice(0, 8),
            })),
            dismissVoiceReply: () => set({ voiceReply: null }),
            setIsVoiceProcessing: (isVoiceProcessing) => set({ isVoiceProcessing }),

            activeAbortController: null,
            setActiveAbortController: (controller) => set({ activeAbortController: controller }),

            spotlightId: null,
            setSpotlightId: (spotlightId) => set(spotlightId
                ? { spotlightId, focusedIncidentId: spotlightId, mapView: { incidentId: spotlightId }, missionProgress: { id: spotlightId, phase: "review" }, incomingAlert: { id: spotlightId, source: "simulation", receivedAt: Date.now() } }
                : { spotlightId }),
            processingBatch: [],
            setProcessingBatch: (processingBatch) => set({ processingBatch }),

            resetSimulation: () => {
                get().activeAbortController?.abort();
                set(initialState);
            },
        }),
        {
            name: cacheName,
            storage: createJSONStorage(() => localStorage),
            // Persist only essential data, not transient UI states
            partialize: (state) => sharedDemoEnabled ? {} : ({
                time: state.time,
                isPlaying: state.isPlaying,
                incidents: state.incidents,
                logs: state.logs,
                agentAuditLogs: state.agentAuditLogs,
                isMockMode: state.isMockMode,
                isMissionComplete: state.isMissionComplete,
                report: state.report,
            }),
        }
    )
);

// Cross-Tab Synchronization: Listen for storage events from other tabs
if (typeof window !== "undefined" && !sharedDemoEnabled) {
    window.addEventListener("storage", (event) => {
        if (event.key === cacheName && event.newValue) {
            try {
                const newState = JSON.parse(event.newValue);
                const currentState = useSimulationStore.getState();

                // Only update if data has actually changed to prevent infinite loops
                const hasChanges =
                    newState.state?.time !== currentState.time ||
                    JSON.stringify(newState.state?.incidents) !== JSON.stringify(currentState.incidents) ||
                    newState.state?.isMissionComplete !== currentState.isMissionComplete;

                if (hasChanges) {
                    // We use setTimeout to avoid race conditions with Zustand's internal handling
                    setTimeout(() => {
                        useSimulationStore.setState({
                            time: newState.state?.time ?? currentState.time,
                            isPlaying: newState.state?.isPlaying ?? currentState.isPlaying,
                            incidents: newState.state?.incidents ?? currentState.incidents,
                            logs: newState.state?.logs ?? currentState.logs,
                            isMockMode: newState.state?.isMockMode ?? currentState.isMockMode,
                            isMissionComplete: newState.state?.isMissionComplete ?? currentState.isMissionComplete,
                            report: newState.state?.report ?? currentState.report,
                        });
                    }, 0);
                }
            } catch (e) {
                console.warn("[STORE] Failed to parse cross-tab sync data", e);
            }
        }
    });
}
