import "server-only";

import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

export async function serverSupabase() {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    if (!url || !key) return null;

    const store = await cookies();
    return createServerClient(url, key, {
        cookies: {
            getAll: () => store.getAll(),
            setAll: (updates) => {
                for (const { name, value, options } of updates) store.set(name, value, options);
            },
        },
    });
}

export async function authorizeOperation(request: Request) {
    const supabase = await serverSupabase();
    const user = supabase ? (await supabase.auth.getUser()).data.user : null;
    if (!user) return Response.json({ error: "Authentication required." }, { status: 401 });

    const origin = request.headers.get("origin");
    if (request.method !== "GET" && origin) {
        const host = request.headers.get("host") ?? new URL(request.url).host;
        if (URL.canParse(origin) && new URL(origin).host === host) return null;
        return Response.json({ error: "Cross-origin request denied." }, { status: 403 });
    }
    return null;
}
