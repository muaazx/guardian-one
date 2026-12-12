// Local types for beta Maps features missing from the installed Google Maps declarations.
export interface Camera3D {
    center: google.maps.LatLngAltitudeLiteral;
    range: number;
    tilt: number;
    heading: number;
}

type AltitudeMode = google.maps.maps3d.AltitudeMode;

export interface GlobeElement extends HTMLElement, Camera3D {
    flyCameraTo(options: { endCamera: Camera3D; durationMillis: number }): void;
    flyCameraAround(options: { camera: Camera3D; durationMillis: number; repeatCount: number }): void;
    stopCameraAnimation(): void;
}

export interface GlobeLibrary {
    Map3DElement: new (options: Camera3D & { mode: "HYBRID"; defaultUIHidden: boolean; gestureHandling: "GREEDY" }) => GlobeElement;
    Marker3DInteractiveElement: new (options: {
        position: google.maps.LatLngAltitudeLiteral;
        altitudeMode: AltitudeMode;
        label: string;
        title: string;
        extruded: boolean;
        drawsWhenOccluded: boolean;
        zIndex: number;
    }) => HTMLElement;
    Polygon3DElement: new (options: {
        path: google.maps.LatLngAltitudeLiteral[];
        altitudeMode: AltitudeMode;
        fillColor: string;
        strokeColor: string;
        strokeWidth: number;
        geodesic: boolean;
    }) => HTMLElement;
    MapMode: { HYBRID: "HYBRID" };
    AltitudeMode: typeof google.maps.maps3d.AltitudeMode;
}

export interface SteadyChangeEvent extends Event {
    isSteady: boolean;
}
