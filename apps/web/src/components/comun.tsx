/* Piezas comunes a todas las pantallas (estilo de los sistemas de Grupo Pecuario). */
import { useId, type ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { motion } from "motion/react";
import { cn } from "@/lib/utils";

export function Encabezado({ titulo, detalle, accion, ancha }: { titulo: string; detalle?: ReactNode; accion?: ReactNode; /** Varios botones: en tablet van debajo del titulo */ ancha?: boolean }) {
  return (
    <header className={cn("flex flex-col gap-4", ancha ? "lg:flex-row lg:items-center lg:justify-between" : "sm:flex-row sm:items-center sm:justify-between")}>
      <div className="min-w-0">
        <h1 className="t-titulo">{titulo}</h1>
        {detalle && <p className="mt-0.5 text-sm text-muted-foreground">{detalle}</p>}
      </div>
      {accion}
    </header>
  );
}

export function Segmentos<T extends string>({ etiqueta, opciones, valor, onChange, className }: {
  etiqueta: string;
  opciones: { valor: T; etiqueta: string; icono?: LucideIcon }[];
  valor: T;
  onChange: (v: T) => void;
  className?: string;
}) {
  const id = useId();
  return (
    <div role="group" aria-label={etiqueta} className={cn("t-nota flex rounded-full border border-border bg-card p-1", className)}>
      {opciones.map((o) => (
        <button
          key={o.valor}
          type="button"
          aria-pressed={valor === o.valor}
          onClick={() => onChange(o.valor)}
          className={cn(
            "relative h-9 flex-1 rounded-full px-3 whitespace-nowrap outline-none transition-colors duration-200 focus-visible:ring-2 focus-visible:ring-ring",
            opciones.length > 3 && "max-sm:px-1",
            valor === o.valor ? "font-semibold text-foreground" : "text-muted-foreground hover:text-foreground",
          )}
        >
          {/* La pastilla se desliza hasta la opcion elegida */}
          {valor === o.valor && (
            <motion.span layoutId={id} className="absolute inset-0 bg-muted ring-1 ring-foreground/25 ring-inset" style={{ borderRadius: 999 }} transition={{ duration: 0.2, ease: "easeOut" }} />
          )}
          <span className="relative flex items-center justify-center gap-1.5">
            {o.icono && <o.icono className="hidden size-4 sm:block" aria-hidden="true" />}
            {o.etiqueta}
          </span>
        </button>
      ))}
    </div>
  );
}

/** El color siempre acompana a un texto. */
export function Estado({ tono, children }: { tono: "bien" | "mal" | "neutro"; children: ReactNode }) {
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap [&>svg]:size-3",
        tono === "bien" && "bg-positivo/12 text-positivo",
        tono === "mal" && "bg-destructive/10 text-destructive",
        tono === "neutro" && "bg-muted text-foreground",
      )}
    >
      {children}
    </span>
  );
}
