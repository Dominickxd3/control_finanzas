import { useState, type CSSProperties } from "react";
import { Banknote, ChevronDown } from "lucide-react";

import { MiniTarjeta } from "@/components/tarjetas/cara";
import { Button } from "@/components/ui/button";
import { useIsMobile } from "@/hooks/use-mobile";
import { colorTarjeta, nombreTarjeta } from "@/lib/bancos";
import { formatMoney } from "@/lib/format";
import type { Tarjeta, Transaccion } from "@/lib/types";

/** Lo que se pago sin tarjeta ni billetera */
export const SIN_TARJETA = 0;

/**
 * Cuanto se gasto con cada tarjeta o billetera en el periodo, tambien las que no se usaron.
 * Al tocar una, la lista muestra solo lo suyo. Si son muchas, se ven las de mas gasto y el resto al pedirlo.
 */
export function GastoPorTarjeta({ transacciones, tarjetas, elegida, onElegir }: { transacciones: Transaccion[]; tarjetas: Tarjeta[]; elegida: number | null; onElegir: (id: number | null) => void }) {
  const [todas, setTodas] = useState(false);
  const alaVista = useIsMobile(640) ? 3 : 5;
  if (!tarjetas.length) return null;
  const totales = new Map(tarjetas.map((t) => [t.Id, 0]));
  for (const t of transacciones) {
    if (t.categoria?.Tipo !== "G") continue;
    const id = tarjetas.some((x) => x.Id === t.TarjetaId) ? t.TarjetaId! : SIN_TARJETA;
    totales.set(id, (totales.get(id) ?? 0) + t.Monto);
  }
  const suma = [...totales.values()].reduce((s, n) => s + Math.max(0, n), 0);
  const lista = [...totales].sort((a, b) => b[1] - a[1]);
  // Por una sola de mas no vale la pena el boton; la elegida no se esconde
  const sobran = lista.length > alaVista + 1;
  const visibles = todas || !sobran ? lista : lista.filter(([id], i) => i < alaVista || id === elegida);

  return (
    <section aria-labelledby="gasto-tarjeta" className="flex flex-col gap-2">
      <div className="flex min-h-11 items-center justify-between gap-2">
        <h2 id="gasto-tarjeta" className="text-sm font-semibold">Gasto por tarjeta</h2>
        {sobran && (
          <Button variant="outline" className="h-11 px-4" aria-expanded={todas} onClick={() => setTodas(!todas)}>
            {todas ? "Ver menos" : `Ver todas (${lista.length})`} <ChevronDown className={`transition-transform duration-200 ${todas ? "rotate-180" : ""}`} />
          </Button>
        )}
      </div>
      <ul className="grid grid-cols-1 gap-2 sm:grid-cols-[repeat(auto-fit,minmax(13rem,1fr))] md:gap-3">
        {visibles.map(([id, total]) => {
          const tarjeta = tarjetas.find((t) => t.Id === id);
          const parte = suma ? (Math.max(0, total) / suma) * 100 : 0;
          return (
            <li key={id} className="color-tarjeta min-w-0" style={{ "--tarjeta-base": tarjeta ? colorTarjeta(tarjeta) : "#6B7280" } as CSSProperties}>
              <button type="button" aria-pressed={elegida === id} onClick={() => onElegir(elegida === id ? null : id)}
                className={`flex h-full w-full flex-col gap-3 rounded-xl border bg-card p-3 text-left text-sm tabular-nums outline-none transition-colors hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring md:p-4 ${elegida === id ? "border-foreground" : "border-border"}`}>
                <span className="flex w-full items-center gap-3">
                  {tarjeta ? <MiniTarjeta t={tarjeta} /> : <Banknote aria-hidden="true" className="size-6 shrink-0 text-muted-foreground" />}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-muted-foreground">{tarjeta ? nombreTarjeta(tarjeta) : "Sin tarjeta"}</span>
                    <span className={`block truncate text-base font-semibold ${total ? "" : "text-muted-foreground"}`}>{formatMoney(total)}</span>
                  </span>
                </span>
                <span className={`flex w-full items-center gap-3 text-xs text-muted-foreground ${total ? "" : "max-sm:hidden"}`}>
                  <span aria-hidden="true" className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted"><span className="block h-full rounded-full bg-(--tarjeta) transition-[width] duration-300" style={{ width: `${parte}%` }} /></span>
                  {parte > 0 && parte < 1 ? "<1" : Math.round(parte)} %
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
