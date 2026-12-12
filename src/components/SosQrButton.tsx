"use client";

import { QrCode, X } from "lucide-react";
import { useId, useRef, useState } from "react";

export function SosQrButton({ label = "Live SOS QR", className = "ui-button whitespace-nowrap lg:px-2.5" }: { label?: string; className?: string }) {
    const titleId = useId();
    const dialog = useRef<HTMLDialogElement>(null);
    const canvas = useRef<HTMLCanvasElement>(null);
    const input = useRef<HTMLInputElement>(null);
    const [url, setUrl] = useState("");
    const [hint, setHint] = useState("");

    async function open() {
        const link = new URL("/sos", window.location.origin).href;
        setUrl(link);
        setHint("");
        dialog.current?.showModal();
        try {
            const { toCanvas } = await import("qrcode");
            if (canvas.current) await toCanvas(canvas.current, link, { width: 240, margin: 4, errorCorrectionLevel: "M" });
        } catch { setHint("QR unavailable. Copy the link below."); }
    }

    async function copy() {
        try { await navigator.clipboard.writeText(url); setHint("Link copied."); }
        catch { input.current?.select(); setHint("Select and copy this link."); }
    }

    return (
        <>
            <button type="button" className={className} onClick={() => void open()}><QrCode className="size-4" /> {label}</button>
            <dialog ref={dialog} className="media-dialog panel fixed inset-0 m-auto w-[calc(100%-2rem)] max-w-sm p-5 text-slate-900" aria-labelledby={titleId}>
                <div className="flex items-center justify-between gap-2">
                    <h2 id={titleId} className="text-lg font-bold">Live SOS intake</h2>
                    <button type="button" aria-label="Close SOS QR" className="ui-button" onClick={() => dialog.current?.close()}><X className="size-4" /></button>
                </div>
                <p className="mt-2 text-sm text-slate-600">Scan to send a report from your phone. No operator login is needed.</p>
                <canvas ref={canvas} className="mx-auto my-3 max-w-full" role="img" aria-label="QR code for the public SOS page" />
                <input ref={input} readOnly value={url} aria-label="Public SOS link" className="w-full rounded-lg border border-outline px-2 py-2 text-sm" />
                <div className="mt-3 flex flex-wrap items-center gap-2">
                    <button type="button" className="ui-button ui-primary" onClick={() => void copy()}>Copy SOS Link</button>
                    <a href={url || "/sos"} target="_blank" rel="noreferrer" className="ui-link">Open SOS page</a>
                    {hint && <span role="status" className="text-xs text-slate-600">{hint}</span>}
                </div>
            </dialog>
        </>
    );
}
