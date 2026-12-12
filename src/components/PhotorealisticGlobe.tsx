"use client";

import { APILoadingStatus, useApiLoadingStatus } from "@vis.gl/react-google-maps";
import { memo, useEffect, useEffectEvent, useImperativeHandle, useRef, useState, type Ref } from "react";
import { incidentTitle } from "@/lib/incident-display";
import type { Camera3D, GlobeElement, GlobeLibrary, SteadyChangeEvent } from "@/lib/maps3d";
import type { Incident, Priority } from "@/lib/types";

const globalCamera: Camera3D = { center: { lat: 24, lng: -20, altitude: 0 }, range: 18_000_000, tilt: 0, heading: 0 };
const pinColors: Record<Priority, string> = { CRITICAL: "#b91c1c", HIGH: "#c2410c", MEDIUM: "#b45309", LOW: "#1d4ed8" };
const orbitDuration = 14_000;
const introOrbitDuration = 84_000;
const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export interface GlobeControls {
    orbit: (position: Incident["location"]) => void;
    stop: () => void;
}

interface Scene {
    map: GlobeElement;
    library: GlobeLibrary;
    PinElement: typeof google.maps.marker.PinElement;
}

function siteCamera(lat: number, lng: number, range = 1500): Camera3D {
    return { center: { lat, lng, altitude: 45 }, range, tilt: 62, heading: 30 };
}

function perimeter(lat: number, lng: number) {
    const radians = Math.PI / 180;
    const origin = lat * radians;
    const distance = 450 / 6_371_000;
    return Array.from({ length: 65 }, (_, index) => {
        const bearing = 2 * Math.PI * index / 64;
        const latitude = Math.asin(Math.sin(origin) * Math.cos(distance) + Math.cos(origin) * Math.sin(distance) * Math.cos(bearing));
        const delta = Math.atan2(Math.sin(bearing) * Math.sin(distance) * Math.cos(origin), Math.cos(distance) - Math.sin(origin) * Math.sin(latitude));
        return { lat: latitude / radians, lng: ((lng + delta / radians + 540) % 360) - 180, altitude: 0 };
    });
}

function samePin(a?: Incident, b?: Incident) {
    return a === b || (!!a && !!b && a.id === b.id && a.priority === b.priority && a.category === b.category &&
        a.location.lat === b.location.lat && a.location.lng === b.location.lng);
}

const GlobePin = memo(function GlobePin({ scene, incident, selected, onSelect }: {
    scene: Scene;
    incident: Incident;
    selected: boolean;
    onSelect: (id: string) => void;
}) {
    const { id, priority } = incident;
    const { lat, lng } = incident.location;
    const title = incidentTitle(id, incident.category);

    useEffect(() => {
        const { map, library, PinElement } = scene;
        const pin = new library.Marker3DInteractiveElement({
            position: { lat, lng, altitude: 45 }, altitudeMode: library.AltitudeMode.RELATIVE_TO_GROUND,
            label: title, title, extruded: true, drawsWhenOccluded: true, zIndex: selected ? 10 : 1,
        });
        pin.append(new PinElement({
            background: pinColors[priority ?? "LOW"], borderColor: "#ffffff", glyphColor: "#ffffff", scale: selected ? 1.15 : 1,
        }));
        function select(event: Event) { event.stopPropagation(); onSelect(id); }
        pin.addEventListener("gmp-click", select);
        map.append(pin);
        return () => {
            pin.removeEventListener("gmp-click", select);
            pin.remove();
        };
    }, [scene, id, lat, lng, priority, selected, title, onSelect]);
    return null;
}, (a, b) => a.scene === b.scene && a.selected === b.selected && a.onSelect === b.onSelect && samePin(a.incident, b.incident));

function Globe({ controls, incidents, selected, target, view, intro, onSelect, onReady, onFailure, onOrbitChange }: {
    controls: Ref<GlobeControls>;
    incidents: Incident[];
    selected?: Incident;
    target?: Incident;
    view: { incidentId: string | null };
    intro: boolean;
    onSelect: (id: string) => void;
    onReady: () => void;
    onFailure: () => void;
    onOrbitChange: (orbiting: boolean) => void;
}) {
    const loadingStatus = useApiLoadingStatus();
    const container = useRef<HTMLDivElement>(null);
    const [scene, setScene] = useState<Scene>();
    const initialView = useRef(view);
    const orbitTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
    const fail = useEffectEvent(onFailure);
    const ready = useEffectEvent(onReady);

    useEffect(() => {
        if (loadingStatus !== APILoadingStatus.LOADED || !container.current) return;
        const host = container.current;
        const probe = document.createElement("canvas");
        probe.width = probe.height = 1;
        const context = probe.getContext("webgl2");
        if (!context) { fail(); return; }
        context.getExtension("WEBGL_lose_context")?.loseContext();

        let cancelled = false;
        let map: GlobeElement | undefined;
        let rendered = false;
        function markReady(event: Event) {
            if (cancelled || rendered || !(event as SteadyChangeEvent).isSteady || !map || !libraries) return;
            rendered = true;
            setScene({ map, library: libraries[0], PinElement: libraries[1].PinElement });
            ready();
        }
        const error = () => { if (!cancelled) fail(); };
        let libraries: [GlobeLibrary, google.maps.MarkerLibrary] | undefined;

        void (async () => {
            try {
                const [maps3d, marker] = await Promise.all([
                    google.maps.importLibrary("maps3d"),
                    google.maps.importLibrary("marker"),
                ]);
                if (cancelled) return;
                const library = maps3d as unknown as GlobeLibrary;
                libraries = [library, marker as google.maps.MarkerLibrary];
                map = new library.Map3DElement({ ...globalCamera, mode: library.MapMode.HYBRID, defaultUIHidden: true, gestureHandling: "GREEDY" });
                map.className = "block h-full w-full";
                map.setAttribute("aria-label", "Interactive 3D globe");
                map.addEventListener("gmp-steadychange", markReady);
                map.addEventListener("gmp-error", error);
                map.addEventListener("webglcontextlost", error, true);
                host.append(map);
            } catch { error(); }
        })();

        return () => {
            cancelled = true;
            clearTimeout(orbitTimer.current);
            if (!map) return;
            map.removeEventListener("gmp-steadychange", markReady);
            map.removeEventListener("gmp-error", error);
            map.removeEventListener("webglcontextlost", error, true);
            map.stopCameraAnimation();
            map.remove();
        };
    }, [loadingStatus]);

    useImperativeHandle(controls, () => ({
        orbit({ lat, lng }) {
            if (!scene) return;
            clearTimeout(orbitTimer.current);
            scene.map.stopCameraAnimation();
            scene.map.flyCameraAround({ camera: siteCamera(lat, lng, 1300), durationMillis: orbitDuration, repeatCount: 1 });
            onOrbitChange(true);
            orbitTimer.current = setTimeout(() => onOrbitChange(false), orbitDuration);
        },
        stop() {
            clearTimeout(orbitTimer.current);
            scene?.map.stopCameraAnimation();
            onOrbitChange(false);
        },
    }), [scene, onOrbitChange]);

    const lat = target?.location.lat;
    const lng = target?.location.lng;
    useEffect(() => {
        if (!scene) return;
        clearTimeout(orbitTimer.current);
        scene.map.stopCameraAnimation();
        onOrbitChange(false);
        if (intro) {
            if (view.incidentId && view !== initialView.current) return;
            const orbit = () => scene.map.flyCameraAround({
                camera: { ...globalCamera, tilt: 9 }, durationMillis: introOrbitDuration, repeatCount: Infinity,
            });
            if (reducedMotion()) Object.assign(scene.map, globalCamera);
            else if (view === initialView.current) orbit();
            else {
                scene.map.flyCameraTo({ endCamera: globalCamera, durationMillis: 2000 });
                orbitTimer.current = setTimeout(orbit, 2050);
            }
            return;
        }
        if (view.incidentId && (lat === undefined || lng === undefined)) return;
        if (!view.incidentId && view === initialView.current) return;
        const camera = lat !== undefined && lng !== undefined ? siteCamera(lat, lng) : globalCamera;
        if (reducedMotion()) Object.assign(scene.map, camera);
        else scene.map.flyCameraTo({ endCamera: camera, durationMillis: view.incidentId ? 2400 : 2000 });
    }, [scene, view, intro, lat, lng, onOrbitChange]);

    useEffect(() => {
        if (!scene) return;
        const { map } = scene;
        function takeControl() {
            clearTimeout(orbitTimer.current);
            map.stopCameraAnimation();
            onOrbitChange(false);
        }
        const events = ["pointerdown", "wheel", "keydown"];
        for (const event of events) map.addEventListener(event, takeControl, { capture: true, passive: true });
        return () => { for (const event of events) map.removeEventListener(event, takeControl, true); };
    }, [scene, onOrbitChange]);

    const ring = selected?.priority === "CRITICAL";
    const ringLat = selected?.location.lat;
    const ringLng = selected?.location.lng;
    useEffect(() => {
        if (!scene || !ring || ringLat === undefined || ringLng === undefined) return;
        const polygon = new scene.library.Polygon3DElement({
            path: perimeter(ringLat, ringLng), altitudeMode: scene.library.AltitudeMode.CLAMP_TO_GROUND,
            fillColor: "rgba(220,38,38,0.16)", strokeColor: "rgba(185,28,28,0.75)", strokeWidth: 2, geodesic: true,
        });
        scene.map.append(polygon);
        return () => polygon.remove();
    }, [scene, ring, ringLat, ringLng]);

    return (
        <div ref={container} className="h-full w-full">
            {scene && incidents.map(incident => <GlobePin key={incident.id} scene={scene} incident={incident} selected={incident.id === selected?.id} onSelect={onSelect} />)}
        </div>
    );
}

export const PhotorealisticGlobe = memo(Globe, (a, b) =>
    a.controls === b.controls && a.intro === b.intro && a.view === b.view &&
    a.onSelect === b.onSelect && a.onReady === b.onReady && a.onFailure === b.onFailure && a.onOrbitChange === b.onOrbitChange &&
    samePin(a.selected, b.selected) && samePin(a.target, b.target) &&
    a.incidents.length === b.incidents.length && a.incidents.every((incident, index) => samePin(incident, b.incidents[index]))
);
