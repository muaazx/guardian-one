export interface GroundedPlace {
    title: string;
    uri: string;
}

export interface FieldConditions {
    observedAt: string;
    weather?: { condition?: string; temperature?: number; wind?: number; gust?: number; visibility?: number };
    air?: { aqi: number; index?: string; category?: string; pollutant?: string; advice?: string };
}

export function validCoordinates(lat: number, lng: number) {
    return Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;
}
