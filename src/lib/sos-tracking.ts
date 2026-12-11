export const rescueStages = ["RECEIVED", "TRIAGED", "AWAITING_APPROVAL", "DISPATCHED", "EN_ROUTE", "RESOLVED"] as const;
export type RescueStage = typeof rescueStages[number];

export interface TrackingAccess {
    incidentId: string;
    trackingToken: string;
}

export interface ShelterOption {
    title: string;
    url: string;
    grounded: boolean;
}

export interface CitizenStatus {
    reference: string;
    stage: RescueStage;
    updatedAt: string;
    assignedUnit: string | null;
    closedWithoutDispatch: boolean;
    originalLanguage: string;
    survivalSteps: { native: string[]; english: string[] };
    nearestShelter: ShelterOption;
}

export const trackingStorageKey = "guardian-one-sos-tracker";
