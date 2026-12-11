"use client";

import { useDemoRealtime } from "@/hooks/useDemoRealtime";
import { useDisasterSimulation } from "@/hooks/useDisasterSimulation";
import { usePathname } from "next/navigation";

function SimulationDriver() {
    useDemoRealtime();
    useDisasterSimulation();
    return null;
}

export function SimulationController() {
    const pathname = usePathname();
    return pathname === "/" || pathname === "/responder" ? <SimulationDriver /> : null;
}
