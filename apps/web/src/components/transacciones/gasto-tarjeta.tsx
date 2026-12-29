import { Banknote } from "lucide-react";

import { MiniTarjeta } from "@/components/tarjetas/cara";
import { nombreTarjeta } from "@/lib/bancos";
import { formatMoney } from "@/lib/format";
import type { Tarjeta, Transaccion } from "@/lib/types";

/** Lo que se pago sin tarjeta ni billetera */
export const SIN_TARJETA = 0;

/** Cuanto se gasto con cada tarjeta o billetera en el periodo. Al tocar una, la lista muestra solo lo suyo. */
export function GastoPorTarjeta({ transacciones, tarjetas, elegida, onElegir }: { transacciones: Transaccion[]; tarjetas: Tarjeta[]; elegida: number | null; onElegir: (id: number | null) => void }) {
  const totales = new Map<number, number>();
  for (const t of transacciones) {
    if (t.categoria?.Tipo !== "G") continue;
    const id = tarjetas.some((x) => x.Id === t.TarjetaId) ? t.TarjetaId! : SIN_TARJETA;
    totales.set(id, (totales.get(id) ?? 0) + t.Monto);
  }
  const suma = [...totales.values()].reduce((s, n) => s + n, 0);
  const lista = [...totales].sort((a, b) => b[1] - a[1]);
  if (!lista.some(([id]) => id !== SIN_TARJETA)) return null;

  return (
    <section aria-labelledby="gasto-tarjeta" className="flex flex-col gap-3">
      <h2 id="gasto-tarjeta" className="text-sm font-semibold">Gasto por tarjeta</h2>
      <ul className="grid grid-cols-1 gap-3 sm:grid-cols-[repeat(auto-fit,minmax(15rem,1fr))]">
        {lista.map(([id, total]) => {
          const tarjeta = tarjetas.find((t) => t.Id === id);
          const parte = suma ? (total / suma) * 100 : 0;
          return (
            <li key={id} className="min-w-0">
              <button type="button" aria-pressed={elegida === id} onClick={() => onElegir(elegida === id ? null : id)}
                className={`flex w-full flex-col gap-3 rounded-xl border bg-card p-4 text-left text-sm tabular-nums outline-none transition-colors hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring ${elegida === id ? "border-foreground" : "border-border"}`}>
                <span className="flex w-full items-center gap-3">
                  {tarjeta ? <MiniTarjeta t={tarjeta} /> : <Banknote aria-hidden="true" className="size-6 shrink-0 text-muted-foreground" />}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-muted-foreground">{tarjeta ? nombreTarjeta(tarjeta) : "Sin tarjeta"}</span>
                    <span className="block text-lg font-semibold">{formatMoney(total)}</span>
                  </span>
                  <span className="shrink-0 self-start text-muted-foreground">{parte > 0 && parte < 1 ? "<1" : Math.round(parte)} %</span>
                </span>
                <span aria-hidden="true" className="h-1.5 w-full overflow-hidden rounded-full bg-muted"><span className="block h-full rounded-full bg-foreground transition-[width] duration-300" style={{ width: `${parte}%` }} /></span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
