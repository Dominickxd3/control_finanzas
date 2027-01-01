import { Banknote, type LucideIcon } from "lucide-react";

import { MiniTarjeta } from "@/components/tarjetas/cara";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { nombreTarjeta } from "@/lib/bancos";
import type { Tarjeta } from "@/lib/types";
import { cn } from "@/lib/utils";

/* Lista para elegir una tarjeta viendo su imagen. La lista del navegador solo admite texto. */

// Radix no acepta una opcion con valor vacio
const VACIO = "vacio";
type Otra = { valor: string; nombre: string; icono?: LucideIcon };

export function ElegirTarjeta({ tarjetas, valor, alElegir, otras = [], otrasPrimero = false, nombre = nombreTarjeta, placeholder = "Elija una tarjeta", className, ...campo }: {
  tarjetas: Tarjeta[];
  valor: string;
  alElegir: (valor: string) => void;
  /** Opciones que no son una tarjeta: «Todas», «Efectivo»... */
  otras?: Otra[];
  otrasPrimero?: boolean;
  nombre?: (t: Tarjeta) => string;
  placeholder?: string;
  className?: string;
  id?: string;
  disabled?: boolean;
  "aria-label"?: string;
}) {
  const sueltas = otras.map(({ valor: v, nombre: texto, icono: Icono = Banknote }) => (
    <SelectItem key={v || VACIO} value={v || VACIO} textValue={texto} className="min-h-12 text-base md:text-sm">
      <span aria-hidden="true" className="flex aspect-[1.586] w-14 shrink-0 items-center justify-center rounded-md bg-muted"><Icono className="size-5 text-muted-foreground" /></span>
      <span className="truncate">{texto}</span>
    </SelectItem>
  ));
  // Sin valor y sin una opcion vacia, se muestra el placeholder
  const actual = valor || (otras.some((o) => !o.valor) ? VACIO : "");
  return (
    <Select value={actual} onValueChange={(v) => alElegir(v === VACIO ? "" : v)} disabled={campo.disabled}>
      <SelectTrigger id={campo.id} aria-label={campo["aria-label"]} className={cn("w-full min-w-0 rounded-xl bg-card px-3 text-base data-[size=default]:h-14 *:data-[slot=select-value]:min-w-0", className)}>
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent position="popper" className="w-(--radix-select-trigger-width) min-w-60 p-1">
        {otrasPrimero && sueltas}
        {tarjetas.map((t) => (
          <SelectItem key={t.Id} value={String(t.Id)} textValue={nombre(t)} className="min-h-12 text-base md:text-sm">
            <MiniTarjeta t={t} className="2xl:[--s:0.19444]" />
            <span className="truncate">{nombre(t)}</span>
          </SelectItem>
        ))}
        {!otrasPrimero && sueltas}
      </SelectContent>
    </Select>
  );
}
