"use client";

import { CloudSun, ExternalLink, Wind } from "lucide-react";
import { useEffect, useState } from "react";
import type { FieldConditions } from "@/lib/field-data";
import { hasMapLocation } from "@/lib/incident-display";
import type { Incident } from "@/lib/types";

const requests = new Map<string, Promise<FieldConditions | null>>();

function readWeather(key: string) {
    const existing = requests.get(key);
    if (existing) return existing;
    const [lat, lng] = key.split(",");
    const pending = fetch("/api/environment?" + new URLSearchParams({ lat, lng }), { signal: AbortSignal.timeout(6500) })
        .then(async response => response.ok ? await response.json() as FieldConditions : null)
        .catch(() => null)
        .finally(() => requests.delete(key));
    requests.set(key, pending);
    return pending;
}

export function IncidentConditions({ incident }: { incident: Incident }) {
    const coordinates = hasMapLocation(incident) && !incident.manual_trace_required
        ? `${incident.location.lat},${incident.location.lng}` : "";
    const [result, setResult] = useState<{ key: string; value: FieldConditions | null }>();
    useEffect(() => {
        if (!coordinates) return;
        const key = coordinates;
        let current = true;
        void readWeather(key).then(value => { if (current) setResult({ key, value }); });
        return () => { current = false; };
    }, [coordinates]);

    const current = result?.key === coordinates ? result : undefined;
    const weather = current?.value?.weather;
    const air = current?.value?.air;
    const advisory = incident.required_asset === "AIR" && Math.max(weather?.wind ?? 0, weather?.gust ?? 0) >= 40;
    const places = incident.nearby_places ?? [];

    return (
        <div className="space-y-2 text-xs">
            {places.length > 0 && (
                <section aria-label="Nearby facilities" className="rounded-lg border border-outline bg-white p-2.5">
                    <h4 className="mb-1 font-semibold">Nearby facilities</h4>
                    <div className="space-y-1.5">
                        {places.map(place => (
                            <div key={place.uri} className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                                <span className="min-w-0 flex-1">{place.title}</span>
                                <a href={place.uri} target="_blank" rel="noreferrer" translate="no" className="pill whitespace-nowrap bg-blue-50 text-blue-800">
                                    Google Maps <ExternalLink className="size-3" />
                                </a>
                            </div>
                        ))}
                    </div>
                    <p className="mt-1.5 text-slate-500">Confirm availability and staging suitability before use.</p>
                </section>
            )}
            {coordinates && (
                <section aria-label="Field Conditions" className="rounded-lg border border-outline bg-slate-50 p-2.5">
                    <h4 className="mb-1 flex items-center gap-1.5 font-semibold"><CloudSun className="size-4 text-brand" /> Field Conditions</h4>
                    {!weather && !air && <p className="text-slate-600">{current ? "Live telemetry unavailable" : "Checking live telemetry…"}</p>}
                    {weather && <p className="text-slate-700">{[weather.condition, weather.temperature == null ? null : `${weather.temperature}°C`,
                        weather.wind == null ? null : `Wind ${weather.wind} km/h`, weather.gust == null ? null : `Gusts ${weather.gust} km/h`,
                        weather.visibility == null ? null : `Visibility ${weather.visibility} km`].filter(Boolean).join(" · ")}</p>}
                    {air && <p className="text-slate-700">{[`AQI ${air.aqi}`, air.index, air.category, air.pollutant].filter(Boolean).join(" · ")}</p>}
                    {air?.advice && <details><summary className="cursor-pointer text-slate-600">Air-quality health note</summary><p className="mt-1">{air.advice}</p></details>}
                    {advisory && <p className="mt-1 flex items-center gap-1 text-amber-900"><Wind className="size-3" /> Air Rescue wind advisory · check flight limits</p>}
                </section>
            )}
        </div>
    );
}
