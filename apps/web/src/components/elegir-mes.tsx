import { useState } from "react";
import { CalendarDays, Check, ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { Popover } from "radix-ui";

import { MESES } from "@/lib/filtro-mes";
import { cn } from "@/lib/utils";

/* Calendario de meses: el año arriba con flechas y los doce meses en cuadricula. */

const FLECHA = "flex size-11 items-center justify-center rounded-full outline-none transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-30 [&_svg]:size-5";

export function ElegirMes({ valor, texto, anios, hay, alElegir, todo, id, disabled, className }: {
  /** "2026-12", "2026-" si es todo el año, o "" si son todos los meses */
  valor: string;
  /** Lo que dice el campo */
  texto: string;
  /** Del mas reciente al mas antiguo */
  anios: string[];
  /** Los meses que no tiene se ven apagados */
  hay: (mes: string) => boolean;
  alElegir: (valor: string) => void;
  /** El boton de abajo, que quita el mes */
  todo: (anio: string) => { valor: string; texto: string };
  id?: string;
  disabled?: boolean;
  className?: string;
}) {
  const [abierto, setAbierto] = useState(false);
  const [anio, setAnio] = useState("");
  const i = anios.indexOf(anio);
  const entero = todo(anio);
  const elegir = (v: string) => { alElegir(v); setAbierto(false); };
  return (
    <Popover.Root open={abierto} onOpenChange={(a) => { if (a) setAnio(anios.includes(valor.slice(0, 4)) ? valor.slice(0, 4) : (anios[0] ?? "")); setAbierto(a); }}>
      <Popover.Trigger id={id} disabled={disabled} aria-label={`Mes: ${texto}`}
        className={cn("flex h-11 min-w-0 items-center gap-2 border border-border bg-card px-4 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50 md:text-sm", className)}>
        <CalendarDays aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
        <span className="min-w-0 flex-1 truncate text-left">{texto}</span>
        <ChevronDown aria-hidden="true" className={cn("size-4 shrink-0 text-muted-foreground transition-transform duration-200", abierto && "rotate-180")} />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content aria-label="Elegir mes" align="start" sideOffset={6} collisionPadding={12}
          className="z-50 max-h-(--radix-popover-content-available-height) w-72 overflow-y-auto rounded-2xl bg-popover p-3 text-popover-foreground shadow-lg ring-1 ring-foreground/10 outline-none duration-150 data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0">
          <div className="flex items-center justify-between">
            <button type="button" aria-label="Año anterior" className={FLECHA} disabled={i >= anios.length - 1} onClick={() => setAnio(anios[i + 1])}><ChevronLeft /></button>
            <p aria-live="polite" className="text-base font-semibold tabular-nums">{anio}</p>
            <button type="button" aria-label="Año siguiente" className={FLECHA} disabled={i <= 0} onClick={() => setAnio(anios[i - 1])}><ChevronRight /></button>
          </div>
          <div className="mt-2 grid grid-cols-3 gap-1">
            {MESES.map((nombre, n) => {
              const mes = `${anio}-${String(n + 1).padStart(2, "0")}`;
              const elegido = mes === valor;
              return (
                <button key={nombre} type="button" aria-label={`${nombre} de ${anio}`} aria-pressed={elegido} disabled={!elegido && !hay(mes)} onClick={() => elegir(mes)}
                  className={cn("h-11 rounded-full text-sm font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:font-normal disabled:text-muted-foreground/50", elegido ? "bg-foreground text-background" : "hover:bg-muted")}>
                  {nombre.slice(0, 3)}
                </button>
              );
            })}
          </div>
          <button type="button" aria-pressed={valor === entero.valor} onClick={() => elegir(entero.valor)}
            className="mt-2 flex h-11 w-full items-center justify-center gap-2 rounded-full border border-border text-sm font-medium outline-none transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring">
            {valor === entero.valor && <Check aria-hidden="true" className="size-4" />}{entero.texto}
          </button>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
