"use client";

import { createBrowserClient } from "@supabase/ssr";
import { demoKey, demoUrl } from "./demo-sync";

export function browserSupabase() {
    return demoUrl && demoKey ? createBrowserClient(demoUrl, demoKey) : null;
}
