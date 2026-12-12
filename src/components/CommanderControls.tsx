"use client";

import { Keyboard, Mic, X } from "lucide-react";
import { memo, useRef, useState } from "react";
import { useAudioCapture } from "@/hooks/useAudioCapture";
import { demoRefreshEvent, settleDemoWrites } from "@/lib/demo-sync";
import { useSimulationStore } from "@/lib/store";
import { humanize } from "@/lib/humanize";
import type { VoiceReply } from "@/lib/voice-command";

interface Recognition {
    lang: string;
    onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
    start(): void;
}

export const CommanderControls = memo(function CommanderControls() {
    const { recording, start, stop } = useAudioCapture();
    const [manual, setManual] = useState(false);
    const [text, setText] = useState("");
    const [error, setError] = useState("");
    const busy = useSimulationStore(state => state.isVoiceProcessing);
    const reply = useSimulationStore(state => state.voiceReply);
    const [dismissed, setDismissed] = useState<VoiceReply | null>(null);
    const unclear = reply?.intent === "GREETING_OR_UNCLEAR" && reply !== dismissed;
    const input = useRef<HTMLInputElement>(null);
    const attempt = useRef(0);

    async function submit(content: string | File) {
        const store = useSimulationStore.getState();
        if (store.isVoiceProcessing) return;
        const token = ++attempt.current;
        setError("");
        store.setIsVoiceProcessing(true);
        const form = new FormData();
        form.append(typeof content === "string" ? "text" : "media", content);
        form.append("incident", store.focusedIncidentId || "");
        try {
            await settleDemoWrites();
            const response = await fetch("/api/command/voice", { method: "POST", body: form, signal: AbortSignal.timeout(45_000) });
            if (response.status === 401) { window.location.assign("/login"); return; }
            const result = await response.json() as VoiceReply & { error?: string };
            if (!response.ok) { setError(humanize(result.error, "Could not send the command. Try again.")); return; }
            const state = useSimulationStore.getState();
            state.setVoiceReply(result, typeof content === "string" ? "Typed command" : "Voice check-in");
            if (result.incidentId) state.setFocusedIncidentId(result.incidentId);
            window.dispatchEvent(new Event(demoRefreshEvent));
            if (typeof content === "string") setText("");
            if (result.intent === "GREETING_OR_UNCLEAR" && !result.heard) setManual(true);
        } catch {
            setError("Could not send the command. Try typing it again.");
            setManual(true);
        } finally {
            if (attempt.current === token) store.setIsVoiceProcessing(false);
        }
    }

    function speechFallback() {
        setManual(true);
        setError("Could not open the microphone. You can type a command or try dictation.");
    }

    function dictate() {
        const browser = window as Window & { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
        const SpeechRecognition = browser.SpeechRecognition ?? browser.webkitSpeechRecognition;
        if (!SpeechRecognition) { setError("Speech-to-text is unavailable. Type the command below."); return; }
        try {
            const recognition = new SpeechRecognition();
            recognition.lang = navigator.language;
            recognition.onresult = event => setText(event.results[0]?.[0]?.transcript ?? "");
            recognition.start();
        } catch { setError("Speech-to-text is unavailable. Type the command below."); }
    }

    return (
        <div>
            <div className="flex gap-1.5">
                <button type="button" className="ui-button ui-primary hud-item touch-none" disabled={busy}
                    onPointerDown={event => {
                        if (event.button !== 0) return;
                        event.currentTarget.setPointerCapture(event.pointerId);
                        void start(submit, speechFallback);
                    }}
                    onPointerUp={stop} onPointerCancel={stop} onLostPointerCapture={stop}
                    onKeyDown={event => { if ([" ", "Enter"].includes(event.key)) { event.preventDefault(); if (!event.repeat) void start(submit, speechFallback); } }}
                    onKeyUp={event => { if ([" ", "Enter"].includes(event.key)) { event.preventDefault(); stop(); } }}
                    onBlur={stop} aria-pressed={recording}>
                    <Mic className="size-4" /> {recording ? "Recording…" : busy ? "Checking your command…" : "Hold to Speak Command"}
                </button>
                <button type="button" className="ui-button hud-item" aria-label="Type a command" aria-expanded={manual} title="Type a command" onClick={() => setManual(!manual)}>
                    <Keyboard className="size-4" /> Type
                </button>
            </div>
            {(manual || unclear || error) && <section aria-label="Command box"
                className="hud-surface absolute inset-x-0 bottom-full z-20 mx-auto mb-2 max-w-sm space-y-2 rounded-xl border p-3">
                <div className="flex items-center justify-between gap-2">
                    <h2 className="text-xs font-bold">Send a command</h2>
                    <button type="button" className="ui-button min-h-7 px-2 py-1" aria-label="Close command box"
                        onClick={() => { setManual(false); setDismissed(reply); setError(""); }}><X className="size-3.5" /></button>
                </div>
            {(manual || unclear) && (
                <div className="flex flex-wrap gap-1" aria-label="Suggested commands">
                    {["Status summary", "Focus top urgent alert", "Approve dispatch"].map(suggestion => (
                        <button type="button" key={suggestion} disabled={busy || recording}
                            className="rounded-full border border-teal-200 bg-teal-50 px-2 py-1 text-left text-[11px] font-semibold text-teal-900 hover:bg-teal-100 disabled:opacity-50"
                            onClick={() => {
                                if (suggestion === "Approve dispatch") {
                                    setManual(true);
                                    setText(suggestion);
                                    requestAnimationFrame(() => input.current?.focus());
                                } else void submit(suggestion);
                            }}>{suggestion}</button>
                    ))}
                </div>
            )}
            {manual && (
                <form className="flex flex-wrap gap-2" onSubmit={event => { event.preventDefault(); if (text.trim()) void submit(text.trim()); }}>
                    <input ref={input} aria-label="Command text" maxLength={1000} value={text} onChange={event => setText(event.target.value)} className="min-w-0 flex-1 rounded-lg border px-2 text-sm" placeholder="Ask for a status update" />
                    <button type="button" className="ui-button" aria-label="Use speech-to-text" disabled={busy} onClick={dictate}><Mic className="size-4" /></button>
                    <button className="ui-button" disabled={busy || !text.trim()}>Send</button>
                </form>
            )}
            {error && <p role="alert" className="text-xs text-red-700">{error}</p>}
            </section>}
        </div>
    );
});
