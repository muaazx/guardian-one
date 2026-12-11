"use client";

import { type FormEvent, useState } from "react";
import { Eye, EyeOff, LockKeyhole } from "lucide-react";
import { BrandMark } from "@/components/BrandMark";
import { loginDestination } from "@/lib/login-path";
import { browserSupabase } from "@/lib/supabase-browser";

export default function LoginPage() {
    const [error, setError] = useState("");
    const [busy, setBusy] = useState(false);
    const [showPassword, setShowPassword] = useState(false);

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

    const inputClass = "block min-h-11 w-full rounded-[10px] border border-slate-300 bg-white px-3 py-2.5 text-sm placeholder:text-slate-400 focus:border-brand";

    return (
        <main className="relative grid min-h-dvh place-items-center overflow-hidden bg-background px-4 py-10">
            <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top_left,#e7f4ef,transparent_40%),radial-gradient(ellipse_at_bottom_right,#e8f0f9,transparent_42%)]" />
            <section aria-labelledby="login-title" className="panel relative w-full max-w-[420px] p-6 sm:p-8">
                <header className="flex flex-col items-center gap-2.5 text-center">
                    <BrandMark large />
                    <h1 id="login-title" className="text-2xl font-extrabold tracking-tight">Guardian One</h1>
                    <p className="text-sm text-slate-600">Emergency Response &amp; AI Dispatch Center</p>
                </header>
                <div className="my-5 flex items-start gap-2.5 rounded-xl border border-teal-100 bg-teal-50 p-3 text-[13px] leading-relaxed text-teal-950">
                    <LockKeyhole aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-brand" />
                    <p><strong>Invite-only access.</strong> Sign in with your authorized operator account.</p>
                </div>
                <form method="post" className="space-y-4" onSubmit={signIn} aria-busy={busy}>
                    <div>
                        <label htmlFor="operator-email" className="mb-1.5 block font-heading text-sm font-bold">Email Address</label>
                        <input id="operator-email" name="email" autoComplete="username" type="email" required className={inputClass} placeholder="you@example.com" />
                    </div>
                    <div>
                        <label htmlFor="operator-password" className="mb-1.5 block font-heading text-sm font-bold">Password</label>
                        <div className="relative">
                            <input id="operator-password" name="password" autoComplete="current-password" required type={showPassword ? "text" : "password"} className={`${inputClass} pr-12`} placeholder="Enter your password" />
                            <button type="button" aria-label={showPassword ? "Hide password" : "Show password"} aria-controls="operator-password" className="absolute inset-y-1 right-1 grid w-10 place-items-center rounded-lg text-slate-600 hover:bg-slate-100" onClick={() => setShowPassword(value => !value)}>
                                {showPassword ? <EyeOff aria-hidden="true" className="size-4" /> : <Eye aria-hidden="true" className="size-4" />}
                            </button>
                        </div>
                    </div>
                    {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p>}
                    <button type="submit" className="ui-button ui-primary min-h-11 w-full" disabled={busy}>{busy ? "Signing in…" : "Sign In"}</button>
                </form>
            </section>
        </main>
    );
}
