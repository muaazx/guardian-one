"use client";

import { Volume2, VolumeX } from "lucide-react";
import { useEffect, useState } from "react";
import { useSimulationStore } from "@/lib/store";

export function VoiceReplyCard() {
    const result = useSimulationStore(state => state.voiceReply);
    const [speaking, setSpeaking] = useState(false);

    useEffect(() => {
        if (!speaking || !result || !("speechSynthesis" in window)) return;
        const speech = new SpeechSynthesisUtterance(result.reply);
        speech.lang = "en";
        window.speechSynthesis.speak(speech);
        return () => window.speechSynthesis.cancel();
    }, [result, speaking]);

    if (!result) return null;
    return (
        <div role="status" className="shrink-0 rounded-lg border border-teal-200 bg-teal-50 p-2.5 text-xs">
            <div className="flex items-center justify-between gap-2">
                <h4 className="font-bold text-teal-950">Voice Command Reply</h4>
                <button type="button" className="ui-button min-h-7 px-2 py-1" title={speaking ? "Mute replies" : "Speak replies"}
                    aria-label={speaking ? "Mute voice reply" : "Unmute voice reply"} aria-pressed={speaking} onClick={() => setSpeaking(value => !value)}>
                    {speaking ? <Volume2 className="size-3.5" /> : <VolumeX className="size-3.5" />}
                </button>
            </div>
            {result.heard && <p className="mt-1 text-slate-600">Heard{result.language ? ` (${result.language})` : ""} <span dir="auto">{result.heard}</span></p>}
            {result.english && result.english !== result.heard && <p className="text-slate-600">English · {result.english}</p>}
            <p className="mt-1"><strong>{result.action}</strong> · {result.reply}</p>
        </div>
    );
}
