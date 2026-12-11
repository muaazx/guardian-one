const googleError = /\b(?:BillingNotEnabled|ClientBillingNotEnabled|InvalidKey|MissingKey|ExpiredKey|RefererNotAllowed|RefererDenied|ApiNotActivated|ApiTargetBlocked|ApiProject|DeletedApiProject|ProjectDenied|OverQuota|InvalidClientId|InvalidAppCheckToken|MalformedCredentials|UnauthorizedURLForClientId|TOSViolation)MapError\b|Google Maps JavaScript API error\s*:/i;
const dialogMessage = /This page can['’]t load Google Maps correctly|Do you own this website\?/i;
const watermark = /For development purposes only/i;
const sdkErrorSelector = ".gm-err-container, .gm-err-message, .gm-err-content";
const dialogSelector = `dialog, [role="dialog"], [role="alertdialog"], .gm-modal, ${sdkErrorSelector}`;
const buttonSelector = 'button, [role="button"], input[type="button"]';

function isOk(button: HTMLElement) {
    return /^ok$/i.test((button.getAttribute("aria-label") || button.getAttribute("value") || button.textContent || "").trim());
}

function dismiss(dialog: HTMLElement) {
    dialog.style.setProperty("display", "none", "important");
    Array.from(dialog.querySelectorAll<HTMLElement>(buttonSelector)).find(isOk)?.click();
    if (dialog instanceof HTMLDialogElement && dialog.open) dialog.close();
    dialog.remove();
}

function inspectGoogleDialogs(mapPanel: HTMLElement | null) {
    let found = false;
    for (const dialog of document.querySelectorAll<HTMLElement>(dialogSelector)) {
        if (!dialog.isConnected || (!dialog.matches(sdkErrorSelector) && !dialogMessage.test(dialog.textContent ?? ""))) continue;
        dismiss(dialog);
        found = true;
    }

    // The SDK can also inject a portal without a dialog role or a Google CSS class.
    if (dialogMessage.test(document.body.textContent ?? "")) {
        for (const button of document.querySelectorAll<HTMLElement>(buttonSelector)) {
            if (!isOk(button) || !button.isConnected) continue;
            for (let shell = button.parentElement; shell && shell !== document.body && shell !== mapPanel; shell = shell.parentElement) {
                if (shell.contains(mapPanel)) break;
                if (!dialogMessage.test(shell.textContent ?? "")) continue;
                dismiss(shell);
                found = true;
                break;
            }
        }
    }

    return found || watermark.test(mapPanel?.querySelector(".gm-style")?.textContent ?? "");
}

function isMapsResource(target: EventTarget | null) {
    if (!(target instanceof HTMLScriptElement || target instanceof HTMLImageElement)) return false;
    const url = URL.canParse(target.src) ? new URL(target.src) : null;
    if (!url) return false;

    if (target instanceof HTMLScriptElement) {
        return url.hostname === "maps.googleapis.com" || url.hostname === "maps.gstatic.com";
    }
    return url.hostname === "tile.googleapis.com" ||
        ((url.hostname === "maps.googleapis.com" || /^mt\d+\.google\.com$/.test(url.hostname)) &&
            /^\/(?:maps\/)?vt(?:\/|$)/.test(url.pathname));
}

function interceptAuthFailure(onAuthFailure: () => void) {
    const name = "gm_authFailure";
    const existing = Object.getOwnPropertyDescriptor(window, name);
    const mapsWindow = window as Window & { gm_authFailure?: () => void };
    let delegate = mapsWindow.gm_authFailure;
    let assigned = false;

    // The SDK loader installs its own callback. Preserve it and report the failure first.
    function callback() {
        onAuthFailure();
        delegate?.call(window);
    }
    const get = () => callback;
    if (existing && !existing.configurable) return () => {};

    Object.defineProperty(window, name, {
        configurable: true,
        enumerable: existing?.enumerable ?? true,
        get,
        set(value: unknown) {
            if (value === callback) return;
            assigned = true;
            delegate = typeof value === "function" ? value as () => void : undefined;
        },
    });

    return () => {
        if (Object.getOwnPropertyDescriptor(window, name)?.get !== get) return;
        if (!assigned && existing) Object.defineProperty(window, name, existing);
        else if (assigned) Object.defineProperty(window, name, { configurable: true, enumerable: existing?.enumerable ?? true, writable: true, value: delegate });
        else Reflect.deleteProperty(window, name);
    };
}

export function watchGoogleMapsFailures(mapPanel: HTMLElement | null, onAuthFailure: () => void, onLoadFailure: () => void) {
    const restoreAuth = interceptAuthFailure(onAuthFailure);
    const restoreConsole = (["error", "warn"] as const).map(method => {
        const previous = console[method];
        const intercept = (...args: unknown[]) => {
            if (args.some(arg => googleError.test(typeof arg === "string" ? arg : arg instanceof Error ? arg.message : ""))) {
                onAuthFailure();
                return;
            }
            previous.apply(console, args);
        };
        console[method] = intercept;
        return () => { if (console[method] === intercept) console[method] = previous; };
    });

    const handleError = (event: Event) => {
        if (event instanceof ErrorEvent && googleError.test(event.message)) onAuthFailure();
        else if (isMapsResource(event.target)) onLoadFailure();
    };
    window.addEventListener("error", handleError, true);

    // Google can add its dialog to the document body, outside the clipped map frame.
    const inspect = () => { if (inspectGoogleDialogs(mapPanel)) onAuthFailure(); };
    const observer = new MutationObserver(inspect);
    observer.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ["role", "open", "class"] });
    inspect();

    return () => {
        observer.disconnect();
        restoreAuth();
        restoreConsole.forEach(restore => restore());
        window.removeEventListener("error", handleError, true);
    };
}
