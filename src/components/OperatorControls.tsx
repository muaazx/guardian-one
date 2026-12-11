"use client";

import { ChevronDown, LogOut, RotateCcw, UserRound } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { browserSupabase } from "@/lib/supabase-browser";

export function OperatorControls({ onReset, resetting }: { onReset: () => void; resetting: boolean }) {
    const [email, setEmail] = useState("");
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const menu = useRef<HTMLDetailsElement>(null);

    useEffect(() => {
        let active = true;
        void browserSupabase()?.auth.getUser().then(({ data }) => {
            if (active) setEmail(data.user?.email ?? "");
        });
        function closeOutside(event: PointerEvent) {
            if (menu.current && !menu.current.contains(event.target as Node)) menu.current.open = false;
        }
        document.addEventListener("pointerdown", closeOutside);
        return () => {
            active = false;
            document.removeEventListener("pointerdown", closeOutside);
        };
    }, []);

    async function signOut() {
        setBusy(true);
        setError("");
        try {
            const result = await browserSupabase()?.auth.signOut({ scope: "local" });
            if (!result || result.error) throw new Error();
            window.location.replace("/login");
        } catch {
            setError("Could not sign out. Try again.");
            setBusy(false);
        }
    }

    const initials = email.split("@")[0].split(/[._-]+/).slice(0, 2).map(word => word[0]).join("").toUpperCase();

    return (
        <details ref={menu} className="relative shrink-0" onKeyDown={event => {
            if (event.key === "Escape" && menu.current) {
                menu.current.open = false;
                menu.current.querySelector("summary")?.focus();
            }
        }}>
            <summary aria-label="Operator profile" className="flex min-h-9 list-none items-center gap-1.5 rounded-full px-1 text-slate-600 hover:bg-slate-100">
                <span className="grid size-8 place-items-center rounded-full bg-teal-100 text-xs font-bold text-teal-900">{initials || <UserRound className="size-4" />}</span>
                <ChevronDown aria-hidden="true" className="size-4" />
            </summary>
            <div className="panel absolute right-0 z-50 mt-2 w-60 p-2">
                <div className="border-b border-outline px-2.5 py-2 text-xs">
                    <span className="font-semibold text-slate-500">Signed in as</span>
                    <p className="mt-1 truncate font-semibold text-slate-900" title={email}>{email || "Operator"}</p>
                </div>
                <button type="button" className="mt-1 flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-sm hover:bg-slate-50" disabled={resetting} onClick={() => {
                    if (menu.current) menu.current.open = false;
                    onReset();
                }}><RotateCcw className="size-4 text-slate-500" /> {resetting ? "Resetting…" : "Reset Demo"}</button>
                <button type="button" className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-sm text-red-700 hover:bg-red-50" disabled={busy} onClick={signOut}>
                    <LogOut className="size-4" /> Sign Out
                </button>
                {error && <p role="alert" className="px-2.5 py-2 text-xs text-red-700">{error}</p>}
            </div>
        </details>
    );
}
