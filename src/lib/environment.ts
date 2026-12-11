import "server-only";
import { coordinateCell, telemetryProviders, validCoordinates, type FieldConditions } from "./field-data";
import { hasMapLocation } from "./incident-display";
import type { Incident } from "./types";

const ttl = 10 * 60_000;
const cache = new Map<string, { expires: number; data: Promise<FieldConditions> }>();
const { google, openMeteo } = telemetryProviders;

type Weather = {
    weatherCondition?: { description?: { text?: string } };
    temperature?: { degrees?: number };
    relativeHumidity?: number;
    precipitation?: { qpf?: { quantity?: number } };
    wind?: { speed?: { value?: number }; gust?: { value?: number }; direction?: { degrees?: number } };
    visibility?: { distance?: number };
};
type Air = {
    indexes?: { code?: string; aqi?: number; displayName?: string; category?: string; dominantPollutant?: string }[];
    pollutants?: { code: string; displayName?: string }[];
    healthRecommendations?: { generalPopulation?: string };
};
type OpenMeteo = { current?: Record<string, number | null> };

async function lookup<Result>(url: URL, init?: RequestInit): Promise<Result | null> {
    try {
        const response = await fetch(url, { ...init, cache: "no-store", signal: AbortSignal.timeout(2500) });
        return response.ok ? await response.json() as Result : null;
    } catch {
        return null;
    }
}

function openMeteoUrl(endpoint: string, lat: number, lng: number, current: string) {
    const url = new URL(endpoint);
    url.search = new URLSearchParams({ latitude: String(lat), longitude: String(lng), current }).toString();
    return url;
}

function weatherDescription(code?: number) {
    if (code === undefined) return undefined;
    if (code === 0) return "Clear";
    if (code <= 3) return "Cloudy";
    if (code <= 48) return "Fog";
    if (code <= 67 || (code >= 80 && code <= 82)) return "Rain";
    return code >= 95 ? "Thunderstorms" : "Snow";
}

async function lookupWeather(lat: number, lng: number, key?: string): Promise<FieldConditions["weather"]> {
    if (key) {
        const url = new URL("https://weather.googleapis.com/v1/currentConditions:lookup");
        url.search = new URLSearchParams({ key, "location.latitude": String(lat), "location.longitude": String(lng), unitsSystem: "METRIC" }).toString();
        const source = await lookup<Weather>(url);
        if (source && Number.isFinite(source.temperature?.degrees) && Number.isFinite(source.wind?.speed?.value) &&
            Number.isFinite(source.wind?.direction?.degrees)) {
            return {
                provider: google,
                condition: source.weatherCondition?.description?.text, temperature: source.temperature?.degrees, humidity: source.relativeHumidity,
                wind: source.wind?.speed?.value, gust: source.wind?.gust?.value, direction: source.wind?.direction?.degrees,
                precipitation: source.precipitation?.qpf?.quantity, visibility: source.visibility?.distance,
            };
        }
    }
    const url = openMeteoUrl("https://api.open-meteo.com/v1/forecast", lat, lng,
        "temperature_2m,relative_humidity_2m,precipitation,weather_code,wind_speed_10m,wind_direction_10m,wind_gusts_10m");
    const source = (await lookup<OpenMeteo>(url))?.current;
    if (!source || ![source.temperature_2m, source.wind_speed_10m, source.wind_direction_10m].some(Number.isFinite)) return;
    return {
        provider: openMeteo, temperature: source.temperature_2m ?? undefined, humidity: source.relative_humidity_2m ?? undefined,
        precipitation: source.precipitation ?? undefined, condition: weatherDescription(source.weather_code ?? undefined),
        wind: source.wind_speed_10m ?? undefined, direction: source.wind_direction_10m ?? undefined, gust: source.wind_gusts_10m ?? undefined,
    };
}

async function lookupAir(lat: number, lng: number, key?: string): Promise<FieldConditions["air"]> {
    if (key) {
        const url = new URL("https://airquality.googleapis.com/v1/currentConditions:lookup");
        url.searchParams.set("key", key);
        const source = await lookup<Air>(url, {
            method: "POST", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ location: { latitude: lat, longitude: lng }, extraComputations: ["HEALTH_RECOMMENDATIONS", "DOMINANT_POLLUTANT_CONCENTRATION", "LOCAL_AQI"] }),
        });
        const index = source?.indexes?.find(value => value.code === "usa_epa" && Number.isFinite(value.aqi)) ??
            source?.indexes?.find(value => value.code !== "uaqi" && Number.isFinite(value.aqi)) ??
            source?.indexes?.find(value => Number.isFinite(value.aqi));
        if (index?.aqi != null) return {
            provider: google, aqi: index.aqi, scale: index.code === "usa_epa" ? "US" : undefined, index: index.displayName, category: index.category,
            pollutant: source?.pollutants?.find(item => item.code === index.dominantPollutant)?.displayName || index.dominantPollutant,
            advice: source?.healthRecommendations?.generalPopulation,
        };
    }
    const url = openMeteoUrl("https://air-quality-api.open-meteo.com/v1/air-quality", lat, lng,
        "us_aqi,pm2_5,pm10,nitrogen_dioxide,ozone");
    const source = (await lookup<OpenMeteo>(url))?.current;
    if (!source || source.us_aqi == null || !Number.isFinite(source.us_aqi)) return;
    return {
        provider: openMeteo, aqi: source.us_aqi, scale: "US", index: "US AQI",
        concentrations: { pm25: source.pm2_5 ?? undefined, pm10: source.pm10 ?? undefined, no2: source.nitrogen_dioxide ?? undefined, ozone: source.ozone ?? undefined },
    };
}

export async function fieldConditions(lat: number, lng: number): Promise<FieldConditions> {
    const observedAt = new Date().toISOString();
    if (!validCoordinates(lat, lng)) return { observedAt };
    const cell = coordinateCell(lat, lng);
    const cached = cache.get(cell);
    if (cached && cached.expires > Date.now()) return cached.data;
    const key = process.env.GOOGLE_MAPS_API_KEY || process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY;
    const data = Promise.all([lookupWeather(lat, lng, key), lookupAir(lat, lng, key)])
        .then(([weather, air]) => ({ observedAt, weather, air }));

    if (cache.size >= 256) cache.delete(cache.keys().next().value!);
    cache.set(cell, { expires: Date.now() + ttl, data });
    return data;
}

export function incidentConditions(incident: Incident) {
    return hasMapLocation(incident) && !incident.manual_trace_required
        ? fieldConditions(incident.location.lat, incident.location.lng) : undefined;
}
