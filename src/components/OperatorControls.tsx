"use client";

import Link from "next/link";
import { LogOut, UserRound } from "lucide-react";
import { useEffect, useState } from "react";
import { browserSupabase } from "@/lib/supabase-browser";

export function OperatorControls({ current }: { current: "command" | "responder" }) {
    const [email, setEmail] = useState("");
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");

    useEffect(() => {
        const supabase = browserSupabase();
        let active = true;
        void supabase?.auth.getUser().then(({ data }) => {
            if (active) setEmail(data.user?.email ?? "");
        });
        return () => { active = false; };
    }, []);

    async function signOut() {
        setBusy(true);
        setError("");
        try {
            const supabase = browserSupabase();
            const result = await supabase?.auth.signOut({ scope: "local" });
            if (!result || result.error) throw new Error();
            window.location.replace("/login");
        } catch {
            setError("Sign out failed. Try again.");
            setBusy(false);
        }
    }

    return (
        <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-200">
            {email && <span className="flex min-w-0 max-w-56 items-center gap-2 rounded-md border border-zinc-600 px-2.5 py-2" title={email}>
                <UserRound aria-hidden="true" className="size-3.5 shrink-0 text-emerald-300" />
                <span className="truncate">{email}</span>
            </span>}
            <Link className="rounded-md border border-emerald-400/45 px-3 py-2 font-semibold text-emerald-200 hover:bg-emerald-400/10" href={current === "command" ? "/responder" : "/"}>
                {current === "command" ? "Responder" : "Command Center"}
            </Link>
            <button type="button" onClick={signOut} disabled={busy} className="flex items-center gap-1.5 rounded-md border border-zinc-600 px-3 py-2 hover:bg-white/10 disabled:opacity-60">
                <LogOut aria-hidden="true" className="size-3.5" /> Sign Out
            </button>
            {error && <span className="text-red-300" role="alert">{error}</span>}
        </div>
    );
}
