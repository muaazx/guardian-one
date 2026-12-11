import { createServerClient } from "@supabase/ssr";
import { type NextRequest, NextResponse } from "next/server";
import { loginDestination } from "@/lib/login-path";

export async function proxy(request: NextRequest) {
    const path = request.nextUrl.pathname;
    if (path === "/api/health" || path === "/sos" || (path === "/api/sos" && request.method === "POST")) return NextResponse.next();
    if (path === "/api/sos/status" && request.method === "GET") return NextResponse.next();

    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    let response = NextResponse.next({ request });
    const supabase = url && key ? createServerClient(url, key, {
        cookies: {
            getAll: () => request.cookies.getAll(),
            setAll: (updates) => {
                for (const { name, value } of updates) request.cookies.set(name, value);
                const next = NextResponse.next({ request });
                for (const cookie of response.cookies.getAll()) next.cookies.set(cookie);
                response = next;
                for (const { name, value, options } of updates) response.cookies.set(name, value, options);
            },
        },
    }) : null;
    const user = supabase ? (await supabase.auth.getUser()).data.user : null;

    let result: NextResponse;
    if (!user && path !== "/login") {
        if (path.startsWith("/api/")) {
            result = NextResponse.json({ error: "Authentication required." }, { status: 401 });
        } else {
            const destination = new URL("/login", request.url);
            destination.searchParams.set("next", path + request.nextUrl.search);
            result = NextResponse.redirect(destination);
        }
    } else if (user && path === "/login") {
        result = NextResponse.redirect(new URL(loginDestination(request.nextUrl.searchParams.get("next")), request.url));
    } else {
        result = response;
    }

    if (result !== response) {
        for (const cookie of response.cookies.getAll()) result.cookies.set(cookie);
    }
    result.headers.set("Cache-Control", "private, no-store");
    return result;
}

export const config = {
    matcher: ["/((?!_next/static|_next/image|_next/webpack-hmr).*)"],
};
