export const voiceIntents = ["STATUS_BRIEF", "FOCUS_INCIDENT", "APPROVE_DISPATCH", "DECLINE_DISPATCH", "DISPATCH_UNIT", "GREETING_OR_UNCLEAR"] as const;
export type VoiceIntent = typeof voiceIntents[number];

export interface VoiceReply {
    intent: VoiceIntent;
    heard: string;
    english: string;
    language?: string;
    action: string;
    reply: string;
    incidentId?: string;
}
