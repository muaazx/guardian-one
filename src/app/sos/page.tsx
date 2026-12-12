"use client";

import { MapPin, Mic, ShieldAlert, Upload } from "lucide-react";
import { useEffect, useState } from "react";
import { BrandMark } from "@/components/BrandMark";
import { LiveRescueTracker } from "@/components/LiveRescueTracker";
import { humanize } from "@/lib/humanize";
import { useAudioCapture } from "@/hooks/useAudioCapture";
import { trackingStorageKey, type CitizenStatus, type TrackingAccess } from "@/lib/sos-tracking";

const cities = {
    Georgetown: [38.9076, -77.0723],
    Ottawa: [45.4215, -75.6972],
    Lahore: [31.5204, 74.3587],
} as const;

export default function SOSPage() {
    const { recording, start, stop } = useAudioCapture();
    const [location, setLocation] = useState<{ name: string; lat: number; lng: number; demo: boolean }>();
    const [locating, setLocating] = useState(false);
    const [text, setText] = useState("");
    const [media, setMedia] = useState<File>();
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const [access, setAccess] = useState<TrackingAccess>();
    const [initial, setInitial] = useState<CitizenStatus>();

    useEffect(() => {
        try {
            const stored = JSON.parse(sessionStorage.getItem(trackingStorageKey) ?? "null");
            if (typeof stored?.incidentId === "string" && typeof stored?.trackingToken === "string") setAccess(stored);
        } catch { /* The tracker can still be used while this page is open. */ }
    }, []);

    function reset() {
        try { sessionStorage.removeItem(trackingStorageKey); } catch { /* Storage may be disabled. */ }
        setAccess(undefined);
        setInitial(undefined);
        setText("");
        setMedia(undefined);
        setLocation(undefined);
        setError("");
    }

    function locate() {
        if (!navigator.geolocation) { setError("Location is unavailable. You can still send a report."); return; }
        setLocating(true);
        navigator.geolocation.getCurrentPosition(
            ({ coords }) => { setLocation({ name: "Current location", lat: coords.latitude, lng: coords.longitude, demo: false }); setLocating(false); setError(""); },
            () => { setLocating(false); setError("Location was unavailable. Describe where you are, or choose a preset for a demo."); },
            { enableHighAccuracy: false, timeout: 8000 },
        );
    }

    async function submit(event: React.FormEvent) {
        event.preventDefault();
        if ((!text.trim() && !media) || busy || recording) return;
        setBusy(true);
        setError("");
        const form = new FormData();
        form.append("text", text.trim());
        if (media) form.append("media", media);
        if (location) {
            form.append("lat", String(location.lat));
            form.append("lng", String(location.lng));
            form.append("locationMode", location.demo ? "demo" : "gps");
            if (location.demo) form.append("demoCity", location.name.split(" ")[0]);
        }
        try {
            const response = await fetch("/api/sos", { method: "POST", body: form, signal: AbortSignal.timeout(70_000) });
            const data = await response.json();
            if (response.ok) {
                const credentials = { incidentId: data.incidentId, trackingToken: data.trackingToken };
                try { sessionStorage.setItem(trackingStorageKey, JSON.stringify(credentials)); } catch { /* Storage may be disabled. */ }
                setInitial(data);
                setAccess(credentials);
            } else setError(humanize(data.error, "Could not submit the report. Try again."));
        } catch { setError("Could not confirm submission. Contact emergency services if you need immediate help."); }
        finally { setBusy(false); }
    }

    return (
        <main className="mx-auto min-h-dvh max-w-lg space-y-5 px-4 py-6 sm:py-10">
            <div className="flex items-center gap-3"><BrandMark /><span className="font-heading font-extrabold">Guardian One</span></div>
            <p className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950"><ShieldAlert className="mt-0.5 size-4 shrink-0" /> For immediate danger, call your local emergency number. Guardian One does not contact emergency services.</p>
            {access ? (
                <LiveRescueTracker key={access.incidentId} access={access} initial={initial} onReset={reset} />
            ) : (
                <>
                <div><h1 className="text-3xl font-extrabold tracking-tight">Send an SOS</h1><p className="mt-2 text-sm text-slate-600">Describe what happened in your own language. Command operators can review your report as it arrives.</p></div>
                <form onSubmit={submit} className="panel space-y-4 p-4 sm:p-5">
                    <label className="block text-sm font-bold">What happened?
                        <textarea value={text} onChange={event => setText(event.target.value)} maxLength={2000} rows={4} className="mt-2 block w-full rounded-xl border border-outline px-3 py-2 text-base font-normal" placeholder="Describe the situation and where it is happening." />
                    </label>
                    <div className="flex flex-wrap gap-2">
                        <button type="button" className="ui-button" disabled={busy} onClick={() => recording ? stop() : void start(setMedia, () => setError("Recording unavailable. Type your report or attach a clip."))}>
                            <Mic className="size-4" /> {recording ? "Stop recording" : "Record voice · 15s"}
                        </button>
                        <label className="ui-button cursor-pointer focus-within:ring-2 focus-within:ring-teal-700">
                            <Upload className="size-4" /> Attach photo or video
                            <input type="file" className="sr-only" aria-label="Attach photo or video" accept="image/jpeg,image/png,image/webp,video/mp4,video/webm,video/quicktime,audio/mp4,audio/webm"
                                onChange={event => { const file = event.target.files?.[0]; if (file && file.size > 6 * 1024 * 1024) setError("Choose a file of 6 MB or less."); else if (file) { setMedia(file); setError(""); } event.target.value = ""; }} />
                        </label>
                    </div>
                    {media && <div className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2 text-sm"><span className="min-w-0 truncate">{media.name}</span><button type="button" className="ui-link shrink-0" onClick={() => setMedia(undefined)}>Remove attachment</button></div>}
                    <fieldset className="space-y-2 border-t border-outline pt-3">
                        <legend className="text-sm font-bold">Location</legend>
                        <button type="button" className="ui-button" onClick={locate} disabled={locating}><MapPin className="size-4" /> {locating ? "Getting location…" : "Use My Current Location"}</button>
                        {location && <p className="text-sm text-teal-800">{location.name} · {location.lat.toFixed(4)}, {location.lng.toFixed(4)}</p>}
                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600"><span>Demo presets</span>{Object.entries(cities).map(([city, [lat, lng]]) => (
                            <button type="button" className="ui-button min-h-8 text-xs" key={city} onClick={() => { setLocation({ name: city + " demo location", lat, lng, demo: true }); setError(""); }}>{city}</button>
                        ))}</div>
                    </fieldset>
                    {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
                    <button className="ui-button ui-primary w-full" disabled={busy || recording || (!text.trim() && !media)}>{busy ? "Sending report…" : "Submit SOS"}</button>
                </form>
                </>
            )}
        </main>
    );
}
