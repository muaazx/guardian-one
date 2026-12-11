"use client";

import { type FormEvent, useState } from "react";
import { ArrowRight, ShieldCheck } from "lucide-react";
import { loginDestination } from "@/lib/login-path";
import { browserSupabase } from "@/lib/supabase-browser";

export default function LoginPage() {
    const [error, setError] = useState("");
    const [busy, setBusy] = useState(false);

    async function signIn(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (busy) return;
        const form = new FormData(event.currentTarget);
        setBusy(true);
        setError("");
        try {
            const supabase = browserSupabase();
            if (!supabase) {
                setError("Sign-in is unavailable. Contact Command.");
                return;
            }
            const { error } = await supabase.auth.signInWithPassword({
                email: String(form.get("email") ?? "").trim(),
                password: String(form.get("password") ?? ""),
            });
            if (error) {
                setError(error.code === "invalid_credentials"
                    ? "The email or password is incorrect."
                    : "Sign-in could not be completed. Contact Command if this persists.");
                return;
            }
            window.location.replace(loginDestination(new URLSearchParams(window.location.search).get("next")));
        } catch {
            setError("Sign-in is unavailable. Try again.");
        } finally {
            setBusy(false);
        }
    }

    return (
        <main className="relative grid min-h-dvh place-items-center overflow-hidden bg-[#090e11] px-5 py-12 text-zinc-100">
            <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top_left,#12382e,transparent_55%)]" />
            <section className="relative w-full max-w-[440px] rounded-2xl border border-emerald-300/25 bg-[#11191d] p-6 shadow-2xl shadow-black/60 sm:p-9" aria-labelledby="login-title">
                <div className="flex items-center gap-4">
                    <span aria-hidden="true" className="grid size-12 place-items-center rounded-xl border border-emerald-400/50 bg-emerald-400/15 font-mono text-xl font-black text-emerald-200">G1</span>
                    <h1 id="login-title" className="text-2xl font-black tracking-tight">GUARDIAN ONE</h1>
                </div>
                <div className="my-7 flex items-start gap-2 rounded-lg border border-emerald-400/30 bg-emerald-950/55 px-3 py-3 text-sm leading-relaxed text-emerald-100">
                    <ShieldCheck aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-emerald-300" />
                    <span><strong>AUTHORIZED OPERATORS ONLY</strong> — Invite-only access managed by Command.</span>
                </div>
                <form method="post" className="space-y-5" onSubmit={signIn} aria-busy={busy}>
                    <label className="block text-sm font-medium text-zinc-200">
                        Email
                        <input name="email" type="email" autoComplete="username" required className="mt-2 block w-full rounded-lg border border-zinc-600 bg-[#0a1013] px-3 py-3 text-zinc-100 outline-none focus:border-emerald-400 focus:ring-2 focus:ring-emerald-400/30" />
                    </label>
                    <label className="block text-sm font-medium text-zinc-200">
                        Password
                        <input name="password" type="password" autoComplete="current-password" required className="mt-2 block w-full rounded-lg border border-zinc-600 bg-[#0a1013] px-3 py-3 text-zinc-100 outline-none focus:border-emerald-400 focus:ring-2 focus:ring-emerald-400/30" />
                    </label>
                    {error && <p role="alert" className="rounded-lg border border-red-400/40 bg-red-950/60 px-3 py-2 text-sm text-red-100">{error}</p>}
                    <button disabled={busy} className="flex w-full items-center justify-between rounded-lg bg-emerald-300 px-4 py-3 font-bold text-[#071410] hover:bg-emerald-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-300 disabled:opacity-60">
                        {busy ? "Signing in…" : "Sign in"}
                        <ArrowRight className="size-4" aria-hidden="true" />
                    </button>
                </form>
            </section>
        </main>
    );
}
