"use client";

import { useEffect, useRef, useState } from "react";

interface Capture {
    recorder?: MediaRecorder;
    stream?: MediaStream;
    timer?: ReturnType<typeof setTimeout>;
    cancelled: boolean;
}

export function useAudioCapture() {
    const current = useRef<Capture | null>(null);
    const [recording, setRecording] = useState(false);

    function stop() {
        const active = current.current;
        if (!active) return;
        setRecording(false);
        clearTimeout(active.timer);
        if (active.recorder) {
            if (active.recorder.state === "recording") active.recorder.stop();
        } else { active.cancelled = true; current.current = null; }
    }

    useEffect(() => () => {
        const active = current.current;
        if (!active) return;
        active.cancelled = true;
        clearTimeout(active.timer);
        if (active.recorder?.state === "recording") active.recorder.stop();
        active.stream?.getTracks().forEach(track => track.stop());
    }, []);

    async function start(save: (audio: File) => void, onFailure: () => void) {
        if (current.current) return;
        const active: Capture = { cancelled: false };
        current.current = active;
        try {
            const type = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"]
                .find(candidate => typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(candidate));
            if (!type || !navigator.mediaDevices) throw new Error("Recording unavailable");
            const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
            active.stream = stream;
            if (active.cancelled) {
                stream.getTracks().forEach(track => track.stop());
                return;
            }
            const recorder = new MediaRecorder(stream, { mimeType: type, audioBitsPerSecond: 64000 });
            const chunks: Blob[] = [];
            active.recorder = recorder;
            recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
            recorder.onerror = () => {
                if (!active.cancelled) {
                    active.cancelled = true;
                    stop();
                    onFailure();
                }
            };
            recorder.onstop = () => {
                clearTimeout(active.timer);
                stream.getTracks().forEach(track => track.stop());
                if (current.current === active) current.current = null;
                if (active.cancelled) return;
                setRecording(false);
                const mime = type.split(";")[0];
                const file = new File(chunks, mime === "audio/mp4" ? "recording.mp4" : "recording.webm", { type: mime });
                if (file.size) save(file);
                else onFailure();
            };
            recorder.start();
            setRecording(true);
            active.timer = setTimeout(stop, 15_000);
        } catch {
            if (current.current === active) current.current = null;
            active.stream?.getTracks().forEach(track => track.stop());
            if (!active.cancelled) onFailure();
        }
    }

    return { recording, start, stop };
}
