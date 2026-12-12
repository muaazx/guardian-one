import { Activity } from "lucide-react";
import type { CascadeRisk } from "@/lib/cascade-risk";
import { humanize } from "@/lib/humanize";
import { cn } from "@/lib/utils";

const colors = {
    LOW: "bg-teal-50 text-teal-900",
    MODERATE: "bg-amber-100 text-amber-900",
    HIGH: "bg-orange-100 text-orange-950",
    CRITICAL: "bg-red-100 text-red-950",
};

export function CascadeForecast({ forecast }: { forecast: Partial<CascadeRisk> }) {
    if (!forecast.cascade_level || !forecast.cascade_risk_15m) return null;
    return (
        <section aria-label="15-Min Outlook" className="space-y-1 rounded-lg border border-outline bg-white p-2.5 text-xs print:p-1.5">
            <div className="flex flex-wrap items-center gap-1.5">
                <h4 className="flex items-center gap-1.5 font-bold text-slate-900"><Activity className="size-3.5 text-teal-700" /> 15-Min Outlook</h4>
                <span className={cn("pill", colors[forecast.cascade_level])}>{humanize(forecast.cascade_level)}</span>
            </div>
            <p className="text-slate-800">{humanize(forecast.cascade_risk_15m, "There is no clear outlook yet.")}</p>
            <p className="text-slate-600">Planning estimate · Check with local response officials.</p>
        </section>
    );
}
