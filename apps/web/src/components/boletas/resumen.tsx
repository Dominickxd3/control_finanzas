import type { TipoBoleta } from "@cf/shared";
import { motion } from "motion/react";
import { formatMoney } from "@/lib/format";
import { claveBoleta, nombreMes, sumaNeto, tipoDe, TIPOS } from "@/lib/boletas";
import type { Boleta } from "@/lib/types";

const ORDEN: TipoBoleta[] = ["M", "G", "C"];

/** Lo recibido en el anio y mes a mes. Al tocar una barra se ve esa boleta. */
export function ResumenAnual({ anio, boletas, abierta, onVer }: { anio: string; boletas: Boleta[]; abierta: string | null; onVer: (clave: string) => void }) {
  const sueldos = boletas.filter((b) => tipoDe(b) === "M");
  const promedio = (f: (b: Boleta) => number) => (sueldos.length ? sueldos.reduce((s, b) => s + f(b), 0) / sueldos.length : 0);
  const tipos = ORDEN.filter((t) => boletas.some((b) => tipoDe(b) === t));
  const meses = Array.from({ length: 12 }, (_, i) => {
    const mes = `${anio}-${String(i + 1).padStart(2, "0")}`;
    const suyas = ORDEN.flatMap((t) => boletas.filter((b) => b.Mes === mes && tipoDe(b) === t));
    return { mes, suyas, total: sumaNeto(suyas), corto: new Date(Number(anio), i, 1).toLocaleDateString("es-PE", { month: "short" }).replace(".", "") };
  });
  const mayor = Math.max(...meses.map((m) => m.total), 1);

  return (
    <section aria-labelledby="boletas-anio" className="flex flex-col gap-6 rounded-xl border border-border bg-card p-5 xl:p-6">
      <div className="flex min-w-0 flex-wrap items-end justify-between gap-x-10 gap-y-4">
        <div>
          <h2 id="boletas-anio" className="text-sm text-muted-foreground">Recibido en {anio}</h2>
          <p className="text-4xl font-semibold tracking-tight tabular-nums">{formatMoney(sumaNeto(boletas))}</p>
        </div>
        <dl aria-label="Resumen del año" className="flex flex-wrap gap-x-8 gap-y-3 text-sm tabular-nums [&_dd]:text-base [&_dd]:font-semibold [&_dt]:text-muted-foreground">
          {sueldos.length > 0 && <div><dt>Sueldo neto promedio</dt><dd>{formatMoney(promedio((b) => b.Neto))}</dd></div>}
          {sueldos.length > 0 && <div><dt>Descuento promedio</dt><dd>{formatMoney(promedio((b) => b.Ingresos - b.Neto))}</dd></div>}
          {tipos.filter((t) => t !== "M").map((t) => <div key={t}><dt>{TIPOS[t].nombre}</dt><dd>{formatMoney(sumaNeto(boletas.filter((b) => tipoDe(b) === t)))}</dd></div>)}
        </dl>
      </div>
      <div className="flex min-w-0 flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-xs text-muted-foreground">
          <p>Neto de cada mes</p>
          {tipos.length > 1 && (
            <ul className="flex flex-wrap gap-x-4 gap-y-1">
              {tipos.map((t) => <li key={t} className="flex items-center gap-1.5"><span aria-hidden="true" className={`size-2.5 rounded-xs ${TIPOS[t].relleno}`} />{TIPOS[t].nombre}</li>)}
            </ul>
          )}
        </div>
        <ol className="flex h-44 gap-1 sm:gap-2">
          {meses.map(({ mes, suyas, total, corto }, i) => {
            const elegido = suyas.some((b) => claveBoleta(b) === abierta);
            const barra = (
              <>
                <span className="flex w-full min-h-0 flex-1 flex-col items-center justify-end gap-1">
                  {total > 0 && <span className={`hidden sm:block ${elegido ? "font-semibold text-foreground" : ""}`}>{Math.round(total).toLocaleString("es-PE")}</span>}
                  <motion.span initial={{ scaleY: 0 }} animate={{ scaleY: 1 }} transition={{ duration: 0.35, delay: i * 0.03 }}
                    className={`flex w-full max-w-9 origin-bottom flex-col-reverse gap-0.5 overflow-hidden rounded-t-sm transition-colors ${elegido ? "text-foreground" : "text-foreground/45 group-hover:text-foreground/70"} ${total ? "" : "border-t border-dashed border-border"}`} style={{ height: total ? `${(total / mayor) * 84}%` : 1 }}>
                    {suyas.map((b) => <span key={claveBoleta(b)} className={TIPOS[tipoDe(b)].relleno} style={{ flex: b.Neto }} />)}
                  </motion.span>
                </span>
                <span className={`w-full truncate border-t pt-1.5 text-center ${elegido ? "border-foreground font-semibold text-foreground" : "border-border"}`}><span className="sm:hidden" aria-hidden="true">{corto.charAt(0).toUpperCase()}</span><span className="hidden sm:inline">{corto}</span></span>
              </>
            );
            const clase = "flex h-full w-full flex-col items-center gap-1.5 rounded-md text-xs text-muted-foreground tabular-nums";
            return (
              <li key={mes} className="min-w-0 flex-1">
                {suyas.length ? (
                  <button type="button" onClick={() => onVer(claveBoleta(suyas[0]))} title={suyas.map((b) => `${TIPOS[tipoDe(b)].nombre}: ${formatMoney(b.Neto)}`).join("\n")}
                    aria-label={`${nombreMes(mes)}, ${formatMoney(total)}. Ver detalle`} aria-pressed={elegido} className={`${clase} group outline-none focus-visible:ring-2 focus-visible:ring-ring`}>{barra}</button>
                ) : <div className={clase} title="Sin boleta">{barra}</div>}
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}
