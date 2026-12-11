export interface GroundedPlace {
    title: string;
    uri: string;
}

export const telemetryProviders = { google: "Google Maps Telemetry", openMeteo: "Live Open-Meteo Fallback" } as const;
type Provider = typeof telemetryProviders[keyof typeof telemetryProviders];

export interface FieldConditions {
    observedAt: string;
    weather?: {
        provider: Provider;
        condition?: string;
        temperature?: number;
        humidity?: number;
        precipitation?: number;
        wind?: number;
        direction?: number;
        gust?: number;
        visibility?: number;
    };
    air?: {
        provider: Provider;
        aqi: number;
        scale?: "US";
        index?: string;
        category?: string;
        pollutant?: string;
        advice?: string;
        concentrations?: { pm25?: number; pm10?: number; no2?: number; ozone?: number };
    };
}

export function validCoordinates(lat: number, lng: number) {
    return Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;
}

export function coordinateCell(lat: number, lng: number) {
    return lat.toFixed(2) + "," + lng.toFixed(2);
}

export function compass(degrees?: number, downwind = false) {
    if (degrees == null || !Number.isFinite(degrees)) return undefined;
    const directions = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
    return directions[(Math.round(degrees / 45) + (downwind ? 4 : 0) + 8) % 8];
}
