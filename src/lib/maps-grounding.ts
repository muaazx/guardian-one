import "server-only";
import { generateGemini } from "./gemini-client";
import { serverDatabase } from "./demo-database";
import { incidentChanges } from "./demo-data";
import { hasMapLocation } from "./incident-display";
import { fieldConditions } from "./environment";
import type { GroundedPlace } from "./field-data";
import type { Incident } from "./types";

export async function enrichIncident(incident: Incident, reportedLocation = false) {
    if (!incident.storage_id || !hasMapLocation(incident) || incident.manual_trace_required ||
        (!reportedLocation && incident.verification_status !== "VERIFIED")) return;
    const { lat, lng } = incident.location;
    await Promise.allSettled([fieldConditions(lat, lng), saveGroundedPlaces(incident.storage_id, lat, lng)]);
}

async function saveGroundedPlaces(id: string, latitude: number, longitude: number) {
    if (!process.env.GEMINI_API_KEY) return;
    const result = await generateGemini({
        contents: `Using Google Maps, look up real facilities near ${latitude}, ${longitude} useful for emergency planning: a hospital or trauma center, an emergency shelter if listed, and a public facility that could be reviewed as a rescue staging point. Cite only returned places. Do not claim a site is open, official, approved, or safe to use without independent verification.`,
        config: { tools: [{ googleMaps: {} }], toolConfig: { retrievalConfig: { latLng: { latitude, longitude } } } },
    }, {
        agent: "Maps", deadlineAt: performance.now() + 4500, tokenBudget: 700, tryNextOnUnsupportedTool: true, quotaScope: "maps",
    });

    const places = new Map<string, GroundedPlace>();
    for (const chunk of result.groundingMetadata?.groundingChunks ?? []) {
        const item = chunk.maps;
        const link = item?.uri || (item as { googleMapsUri?: string } | undefined)?.googleMapsUri;
        if (!item?.title || !link || !URL.canParse(link)) continue;
        const url = new URL(link);
        if (url.protocol !== "https:" || !["www.google.com", "maps.google.com", "maps.app.goo.gl"].includes(url.hostname) ||
            (url.hostname === "www.google.com" && !url.pathname.startsWith("/maps"))) continue;
        places.set(url.href, { title: item.title.slice(0, 160), uri: url.href });
    }
    if (!places.size) return;
    await serverDatabase()?.rpc("update_demo_incident", {
        incident_key: id, changes: incidentChanges({ nearby_places: [...places.values()].slice(0, 6) }),
    }).abortSignal(AbortSignal.timeout(2500));
}
