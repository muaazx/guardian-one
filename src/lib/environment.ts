import "server-only";
import { validCoordinates, type FieldConditions } from "./field-data";

const ttl = 10 * 60_000;
const cache = new Map<string, { expires: number; data: Promise<FieldConditions> }>();

type Weather = {
    currentTime?: string;
    weatherCondition?: { description?: { text?: string } };
    temperature?: { degrees?: number };
    wind?: { speed?: { value?: number }; gust?: { value?: number } };
    visibility?: { distance?: number };
};
type Air = {
    dateTime?: string;
    indexes?: { code?: string; aqi?: number; displayName?: string; category?: string; dominantPollutant?: string }[];
    pollutants?: { code: string; displayName?: string }[];
    healthRecommendations?: { generalPopulation?: string };
};

async function lookup<Result>(url: URL, init?: RequestInit): Promise<Result | null> {
    try {
        const response = await fetch(url, { ...init, cache: "no-store", signal: AbortSignal.timeout(3200) });
        return response.ok ? await response.json() as Result : null;
    } catch {
        return null;
    }
}

export async function fieldConditions(lat: number, lng: number): Promise<FieldConditions> {
    const key = process.env.GOOGLE_MAPS_API_KEY || process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY;
    const observedAt = new Date().toISOString();
    if (!key || !validCoordinates(lat, lng)) return { observedAt };
    const cell = lat.toFixed(2) + "," + lng.toFixed(2);
    const cached = cache.get(cell);
    if (cached && cached.expires > Date.now()) return cached.data;

    const weatherUrl = new URL("https://weather.googleapis.com/v1/currentConditions:lookup");
    weatherUrl.search = new URLSearchParams({ key, "location.latitude": String(lat), "location.longitude": String(lng), unitsSystem: "METRIC" }).toString();
    const airUrl = new URL("https://airquality.googleapis.com/v1/currentConditions:lookup");
    airUrl.searchParams.set("key", key);

    const data = Promise.all([
        lookup<Weather>(weatherUrl),
        lookup<Air>(airUrl, {
            method: "POST", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ location: { latitude: lat, longitude: lng }, extraComputations: ["HEALTH_RECOMMENDATIONS", "DOMINANT_POLLUTANT_CONCENTRATION", "LOCAL_AQI"] }),
        }),
    ]).then(([weather, air]) => {
        const index = air?.indexes?.find(item => item.code !== "uaqi" && Number.isFinite(item.aqi))
            ?? air?.indexes?.find(item => Number.isFinite(item.aqi));
        return {
            observedAt: weather?.currentTime || air?.dateTime || observedAt,
            weather: weather ? {
                condition: weather.weatherCondition?.description?.text, temperature: weather.temperature?.degrees,
                wind: weather.wind?.speed?.value, gust: weather.wind?.gust?.value, visibility: weather.visibility?.distance,
            } : undefined,
            air: index?.aqi !== undefined ? {
                aqi: index.aqi, index: index.displayName, category: index.category,
                pollutant: air?.pollutants?.find(item => item.code === index.dominantPollutant)?.displayName || index.dominantPollutant,
                advice: air?.healthRecommendations?.generalPopulation,
            } : undefined,
        };
    });

    if (cache.size >= 256) cache.delete(cache.keys().next().value!);
    cache.set(cell, { expires: Date.now() + ttl, data });
    return data;
}
