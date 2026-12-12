"use client";

import { Volume2, VolumeX, X } from "lucide-react";
import { useEffect, useState } from "react";
import { humanize } from "@/lib/humanize";
import { useSimulationStore } from "@/lib/store";

export function VoiceReplyCard() {
    const result = useSimulationStore(state => state.voiceReply);
    const dismiss = useSimulationStore(state => state.dismissVoiceReply);
    const [speaking, setSpeaking] = useState(false);
    const reply = humanize(result?.reply, "Try a status update or name a location.");

    useEffect(() => {
        if (!speaking || !result || !("speechSynthesis" in window)) return;
        const speech = new SpeechSynthesisUtterance(reply);
        speech.lang = "en";
        window.speechSynthesis.speak(speech);
        return () => window.speechSynthesis.cancel();
    }, [result, reply, speaking]);

    if (!result) return null;
    return (
        <div role="status" className="mb-3 shrink-0 rounded-lg border border-teal-200 bg-teal-50 p-2.5 text-xs">
            <div className="flex items-center justify-between gap-2">
                <h4 className="font-bold text-teal-950">Command reply</h4>
                <div className="flex gap-1"><button type="button" className="ui-button min-h-7 px-2 py-1" title={speaking ? "Mute replies" : "Speak replies"}
                    aria-label={speaking ? "Mute voice reply" : "Unmute voice reply"} aria-pressed={speaking} onClick={() => setSpeaking(value => !value)}>
                    {speaking ? <Volume2 className="size-3.5" /> : <VolumeX className="size-3.5" />}
                </button>
                <button type="button" className="ui-button min-h-7 px-2 py-1" aria-label="Dismiss command reply" onClick={dismiss}><X className="size-3.5" /></button></div>
            </div>
            {result.heard && <p className="mt-1 text-slate-600">Heard{result.language ? ` (${result.language})` : ""} <span dir="auto">{humanize(result.heard)}</span></p>}
            {result.english && result.english !== result.heard && <p className="text-slate-600">English · {humanize(result.english)}</p>}
            <p className="mt-1"><strong>{humanize(result.action, "Command received")}</strong> · {reply}</p>
        </div>
    );
}
