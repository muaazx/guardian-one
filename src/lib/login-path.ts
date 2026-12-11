export function loginDestination(value: string | null) {
    if (!value?.startsWith("/") || value.startsWith("//") || value.includes("\\")) return "/";
    try {
        const url = new URL(value, "https://guardian.invalid");
        if (url.origin === "https://guardian.invalid" &&
            !/^\/(?:login|api|_next)(?:\/|$)/.test(url.pathname)) {
            return url.pathname + url.search + url.hash;
        }
    } catch { /* Fall back to the command dashboard. */ }
    return "/";
}
