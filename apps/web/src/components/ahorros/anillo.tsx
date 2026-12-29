import { cn } from "@/lib/utils";

export function Anillo({ porcentaje, className }: { porcentaje: number; className?: string }) {
  const pct = Math.max(0, Math.min(100, Math.round(porcentaje)));
  return (
    <svg viewBox="0 0 44 44" className={cn("size-12 shrink-0", className)} role="img" aria-label={`${pct} % completado`}>
      <circle cx="22" cy="22" r="19" fill="none" strokeWidth="4" className="stroke-border" />
      <circle cx="22" cy="22" r="19" fill="none" strokeWidth="4" strokeLinecap="round" pathLength="100"
        strokeDasharray={`${pct} 100`} transform="rotate(-90 22 22)" className={cn("anillo-arco", pct === 100 ? "stroke-positivo" : "stroke-primary")} opacity={pct ? 1 : 0} />
      <text x="22" y="22" textAnchor="middle" dominantBaseline="central" className="fill-foreground text-[11px] font-semibold">
        {pct}%
      </text>
    </svg>
  );
}
