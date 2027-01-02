import type { Descuento } from "@cf/shared";
import { Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const HABITUALES = ["AFP", "ONP", "Préstamo", "Otro"];
/** Lo que ya se pago antes: la boleta lo resta, pero es parte del ingreso */
const ADELANTOS = ["Anticipo de sueldo", "Adelanto de vacaciones", "Otro"];

export type FilaDescuento = { id: number; Nombre: string; Monto: string };
let siguiente = 0;
const fila = (Nombre: string, Monto = ""): FilaDescuento => ({ id: siguiente++, Nombre, Monto });

export const aFilas = (descuentos: Descuento[] = []) => descuentos.map((d) => fila(d.Nombre, String(d.Monto)));
export const aDescuentos = (filas: FilaDescuento[]): Descuento[] => filas.map((d) => ({ Nombre: d.Nombre, Monto: Number(d.Monto) || 0 }));

/** Lista editable de descuentos del sueldo o, con `adelantos`, de lo que ya recibio antes. */
export function FilasDescuentos({ filas, onChange, maximo, nota, adelantos = false }: { filas: FilaDescuento[]; onChange: (f: FilaDescuento[]) => void; maximo: number; nota: string; adelantos?: boolean }) {
  const uno = adelantos ? "adelanto" : "descuento";
  const cambiar = (id: number, dato: Partial<FilaDescuento>) => onChange(filas.map((d) => (d.id === id ? { ...d, ...dato } : d)));
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-2 text-sm font-semibold">{adelantos ? "Ya recibió antes" : "Descuentos"} <span className="font-normal text-muted-foreground">{nota}</span></legend>
      {filas.map((d, i) => (
        <div key={d.id} className="entra flex items-center gap-2">
          <Input aria-label={`Nombre del ${uno} ${i + 1}`} required minLength={2} maxLength={40} value={d.Nombre} className="h-11 min-w-0 flex-1"
            onChange={(e) => cambiar(d.id, { Nombre: e.target.value })} />
          <Input aria-label={`Monto del ${uno} ${i + 1}`} required type="number" min="0.01" step="0.01" inputMode="decimal" placeholder="S/ 0.00" value={d.Monto}
            className="h-11 w-28 shrink-0 text-right tabular-nums [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
            onChange={(e) => cambiar(d.id, { Monto: e.target.value })} />
          <Button type="button" variant="ghost" size="icon" className="size-11 shrink-0" aria-label={`Quitar ${d.Nombre || uno}`}
            onClick={() => onChange(filas.filter((x) => x.id !== d.id))}>
            <X />
          </Button>
        </div>
      ))}
      {filas.length < maximo && (
        <div className="flex flex-wrap gap-2">
          {(adelantos ? ADELANTOS : HABITUALES).filter((n) => n === "Otro" || !filas.some((d) => d.Nombre === n)).map((n) => (
            <Button key={n} type="button" variant="outline" className="h-11 px-3" aria-label={adelantos && n === "Otro" ? "Agregar otro adelanto" : `Agregar ${n}`} onClick={() => onChange([...filas, fila(n === "Otro" ? "" : n)])}>
              <Plus /> {n}
            </Button>
          ))}
        </div>
      )}
    </fieldset>
  );
}
