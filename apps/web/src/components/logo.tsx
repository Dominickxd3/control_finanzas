import { useId } from "react";

import { BARRAS, CURVA, LETRA, MARCO } from "@/lib/marca";
import { cn } from "@/lib/utils";

/** Simbolo de FinanzasDon. El azul pasa a blanco en modo oscuro para que se distinga. */
export function Simbolo({ className }: { className?: string }) {
  const verde = useId();
  return (
    <svg viewBox={Object.values(MARCO).join(" ")} aria-hidden="true" className={cn("text-[#0a3158] dark:text-white", className)}>
      {LETRA.map((d) => <path key={d} fill="currentColor" d={d} />)}
      <linearGradient id={verde} x1="0" y1="0" x2="0" y2="1"><stop stopColor="#69c33d" /><stop offset="1" stopColor="#2c9a1c" /></linearGradient>
      {BARRAS.map((d) => <path key={d} fill={`url(#${verde})`} d={d} />)}
      <path fill="#2b9a1f" d={CURVA} />
    </svg>
  );
}

export const Nombre = ({ className }: { className?: string }) => (
  <strong className={cn("font-bold text-[#0a2240] dark:text-foreground", className)}>Finanzas<span className="text-[#23871a] dark:text-[#5cc23c]">Don</span></strong>
);
