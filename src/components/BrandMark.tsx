import { Shield } from "lucide-react";

export function BrandMark({ large = false }: { large?: boolean }) {
    return (
        <span aria-hidden="true" className={large
            ? "relative grid size-16 shrink-0 place-items-center rounded-2xl bg-teal-50 text-brand"
            : "relative grid size-9 shrink-0 place-items-center rounded-[10px] bg-brand text-white"}>
            <Shield className={large ? "size-10" : "size-6"} strokeWidth={1.6} />
            <span className={large ? "absolute top-[24px] font-heading text-xs font-extrabold" : "absolute top-[13px] font-heading text-[9px] font-extrabold"}>G1</span>
        </span>
    );
}
