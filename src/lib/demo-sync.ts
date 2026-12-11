import type { DemoWrite } from "./demo-data";

export const demoUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
export const demoKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
export const sharedDemoEnabled = Boolean(demoUrl && demoKey);
export const demoRefreshEvent = "guardian-one:demo-refresh";

let pending = Promise.resolve();
let revision = 0;
let resetting = false;

export function writeDemo(change: DemoWrite, onError: () => void) {
    if (!sharedDemoEnabled || resetting) return;
    revision++;
    pending = pending.then(async () => {
        const response = await fetch("/api/demo", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(change),
            signal: AbortSignal.timeout(5500),
        });
        if (!response.ok) throw new Error("Demo write failed");
    }).catch(onError).finally(() => {
        window.dispatchEvent(new Event(demoRefreshEvent));
    });
}

export async function settleDemoWrites() {
    let lastWrite: Promise<void>;
    do {
        lastWrite = pending;
        await lastWrite;
    } while (lastWrite !== pending);
    return revision;
}

export function demoRevision() {
    return revision;
}

export async function resetSharedDemo(stop: () => void) {
    if (resetting) return;
    resetting = true;
    revision++;
    stop();
    try {
        if (sharedDemoEnabled) {
            await settleDemoWrites();
            const response = await fetch("/api/demo", { method: "DELETE" });
            if (!response.ok) throw new Error("Demo reset failed");
        }
    } finally {
        resetting = false;
        if (sharedDemoEnabled) window.dispatchEvent(new Event(demoRefreshEvent));
    }
}
