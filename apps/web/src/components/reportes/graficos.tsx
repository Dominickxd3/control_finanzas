/* Graficos de Reportes: cifras que corren, barras apiladas por dia o mes y dona por categoria.
   Todos responden al puntero y al teclado; tocar una parte filtra el resto de la pantalla. */
import { useEffect, useRef, useState } from "react";
import { animate, motion, useReducedMotion } from "motion/react";

import { formatMoney, parseDate, toDateInputValue } from "@/lib/format";
import type { Tramo } from "@/lib/reporte";

/** El color de la categoria, ajustado para que se lea en claro y oscuro */
export const tinte = (color?: string | null) => `color-mix(in srgb, ${color ?? "#6B7280"} 88%, var(--foreground))`;

/** Pasa de la cifra anterior a la nueva en lugar de saltar. */
export function Cifra({ valor, className }: { valor: number; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const previo = useRef(0);
  const quieto = useReducedMotion();
  useEffect(() => {
    const el = ref.current!;
    const control = animate(previo.current, valor, {
      duration: quieto ? 0 : 0.5, ease: "easeOut",
      onUpdate: (v) => { previo.current = v; el.textContent = formatMoney(v); },
      onComplete: () => { previo.current = valor; el.textContent = formatMoney(valor); },
    });
    return () => control.stop();
  }, [valor, quieto]);
  return (
    <span className={className}>
      <span className="sr-only">{formatMoney(valor)}</span>
      <span ref={ref} aria-hidden="true" />
    </span>
  );
}

/** Lo que se dibuja: una categoria donde le devolvieron mas de lo que gasto queda en negativo y no tiene tamaño */
const conTamano = <G extends { total: number }>(grupos: G[]) => grupos.filter((g) => g.total > 0);

/** Tope del eje: un numero redondo apenas mayor que la barra mas alta */
function tope(max: number) {
  const base = 10 ** Math.floor(Math.log10(max || 1));
  return [1, 1.5, 2, 3, 4, 5, 6, 8, 10].map((n) => n * base).find((n) => n >= max) ?? max;
}

export function BarrasTiempo({ tramos, colores, elegido, onElegir }: {
  tramos: Tramo[]; colores: Map<string, string | null>; elegido: string | null; onElegir: (clave: string) => void;
}) {
  const [foco, setFoco] = useState<number | null>(null);
  const alto = tope(Math.max(...tramos.map((t) => t.total), 0));
  const activo = foco == null ? null : tramos[foco];
  const lugar = foco == null ? 0 : ((foco + 0.5) / tramos.length) * 100;
  const cada = Math.ceil(tramos.length / 8); // que las etiquetas no se encimen
  return (
    <div className="flex gap-2">
      <div aria-hidden="true" className="flex h-52 w-10 shrink-0 flex-col justify-between text-right text-[11px] leading-none text-muted-foreground tabular-nums">
        {[alto, alto / 2, 0].map((v) => <span key={v}>{v.toLocaleString("es-PE", { maximumFractionDigits: 1 })}</span>)}
      </div>
      <div className="relative min-w-0 flex-1" onPointerLeave={() => setFoco(null)}>
        <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 flex h-52 flex-col justify-between">
          {[0, 1, 2].map((i) => <span key={i} className="h-px bg-border" />)}
        </div>
        <div className="relative flex h-52">
          {tramos.map((t, i) => (
            <button key={t.clave} type="button" disabled={!t.total} aria-pressed={elegido === t.clave} aria-label={`${t.nombre}: ${formatMoney(t.total)}`}
              onClick={() => onElegir(t.clave)} onPointerEnter={() => setFoco(i)} onFocus={() => setFoco(i)} onBlur={() => setFoco(null)}
              className={`group flex h-full min-w-0 flex-1 flex-col justify-end rounded-t-md px-px outline-none transition-[opacity,background-color] duration-200 enabled:cursor-pointer enabled:hover:bg-muted/70 focus-visible:ring-2 focus-visible:ring-ring sm:px-0.5 ${elegido && elegido !== t.clave ? "opacity-30" : ""}`}>
              <motion.span initial={{ height: 0 }} animate={{ height: `${Math.max(0, t.total / alto) * 100}%` }} transition={{ duration: 0.45, delay: Math.min(i, 30) * 0.008, ease: "easeOut" }}
                className={`mx-auto flex w-full max-w-9 flex-col-reverse gap-0.5 overflow-hidden rounded-t ${t.total > 0 ? "min-h-1" : ""}`}>
                {conTamano(t.partes).map((p) => <span key={p.nombre} className="w-full" style={{ flex: `${p.total} 1 0`, backgroundColor: tinte(colores.get(p.nombre)) }} />)}
              </motion.span>
            </button>
          ))}
        </div>
        <div aria-hidden="true" className="mt-2 flex text-[11px] text-muted-foreground tabular-nums">
          {tramos.map((t, i) => <span key={t.clave} className="flex min-w-0 flex-1 justify-center overflow-visible whitespace-nowrap">{i % cada === 0 ? t.corto : ""}</span>)}
        </div>
        {activo && activo.total !== 0 && (
          <div role="presentation" className="pointer-events-none absolute top-0 z-10 w-48 rounded-xl border border-border bg-popover p-3 text-xs shadow-lg transition-[left] duration-150"
            style={lugar < 50 ? { left: `calc(${lugar}% + 14px)` } : { right: `calc(${100 - lugar}% + 14px)` }}>
            <p className="text-muted-foreground">{activo.nombre}</p>
            <p className="text-base font-semibold tabular-nums">{formatMoney(activo.total)}</p>
            <ul className="mt-1.5 flex flex-col gap-1">
              {activo.partes.slice(0, 5).map((p) => (
                <li key={p.nombre} className="flex items-center gap-2">
                  <span className="h-0.5 w-3 shrink-0 rounded-full" style={{ backgroundColor: tinte(colores.get(p.nombre)) }} />
                  <span className="min-w-0 flex-1 truncate text-muted-foreground">{p.nombre}</span>
                  <span className="font-medium tabular-nums">{formatMoney(p.total)}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}

const SEMANA = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];

/** Un cuadro por dia con su monto; la barra compara con el dia mas alto y lleva el color de cada categoria. */
/** Para recuadros angostos: 350, 1.6k. El monto exacto va en la etiqueta. */
const corto = (n: number) => (n < 1000 ? String(Math.round(n)) : `${(n / 1000).toFixed(n < 9950 ? 1 : 0)}k`);

export function CalendarioGastos({ tramos, colores, elegido, onElegir }: {
  tramos: Tramo[]; colores: Map<string, string | null>; elegido: string | null; onElegir: (clave: string) => void;
}) {
  const mayor = Math.max(...tramos.map((t) => t.total), 1);
  const hoy = toDateInputValue(new Date());
  const antes = (parseDate(tramos[0].clave).getDay() + 6) % 7; // la semana empieza el lunes
  return (
    <div className="flex flex-1 flex-col gap-1.5">
      <div aria-hidden="true" className="grid grid-cols-7 gap-1 text-center text-xs text-muted-foreground sm:gap-1.5">
        {SEMANA.map((d) => <span key={d}>{d}</span>)}
      </div>
      <div className="grid flex-1 auto-rows-[minmax(4.25rem,1fr)] grid-cols-7 gap-1 sm:gap-1.5">
        {tramos.map((t, i) => (
          <button key={t.clave} type="button" disabled={!t.total} aria-pressed={elegido === t.clave} aria-label={`${t.nombre}: ${formatMoney(t.total)}`} onClick={() => onElegir(t.clave)}
            title={t.total ? t.partes.map((p) => `${p.nombre}: ${formatMoney(p.total)}`).join("\n") : undefined}
            style={i === 0 ? { gridColumnStart: antes + 1 } : undefined}
            className={`@container flex min-w-0 flex-col justify-between rounded-lg border px-0.5 py-1.5 text-left tabular-nums outline-none transition-[opacity,background-color,border-color] duration-200 focus-visible:ring-2 focus-visible:ring-ring sm:p-2 ${
              t.total ? "border-border bg-muted enabled:hover:border-foreground/40" : "border-transparent"} ${elegido === t.clave ? "border-foreground!" : elegido ? "opacity-50 hover:opacity-100" : ""}`}>
            <span className={`text-xs ${t.clave === hoy ? "font-semibold underline decoration-2 underline-offset-2" : t.total ? "" : "text-muted-foreground"}`}>{t.corto}</span>
            {t.total !== 0 && (
              <>
                <span className="text-[11px] font-semibold whitespace-nowrap @min-[3.75rem]:text-xs @min-[5.5rem]:hidden">{corto(t.total)}</span>
                <span className="hidden text-sm font-semibold whitespace-nowrap @min-[5.5rem]:block">{formatMoney(t.total)}</span>
                {t.total > 0 && <motion.span initial={{ width: 0 }} animate={{ width: `${(t.total / mayor) * 100}%` }} transition={{ duration: 0.4, ease: "easeOut" }} className="flex h-1.5 min-w-1.5 gap-px overflow-hidden rounded-full">
                  {conTamano(t.partes).map((p) => <span key={p.nombre} style={{ flex: `${p.total} 1 0`, backgroundColor: tinte(colores.get(p.nombre)) }} />)}
                </motion.span>}
              </>
            )}
          </button>
        ))}
      </div>
    </div>
  );
}

/** Anillo con una porcion por categoria; al centro, la elegida (o la señalada) o el total. */
export function Dona({ grupos, colores, total, elegido, foco, onElegir, onFoco }: {
  grupos: { nombre: string; total: number }[]; colores: Map<string, string | null>; total: number;
  elegido: string | null; foco: string | null; onElegir: (nombre: string) => void; onFoco: (nombre: string | null) => void;
}) {
  const resaltado = foco ?? elegido;
  const grupo = grupos.find((g) => g.nombre === resaltado);
  const visibles = conTamano(grupos);
  const suma = visibles.reduce((s, g) => s + g.total, 0);
  const separa = visibles.length > 1 ? 0.7 : 0;
  let antes = 0;
  return (
    <div className="relative mx-auto size-44 shrink-0">
      <svg viewBox="0 0 100 100" aria-hidden="true" className="size-full -rotate-90">
        {visibles.map((g) => {
          const parte = (g.total / suma) * 100;
          const inicio = antes;
          antes += parte;
          return (
            <motion.circle key={g.nombre} cx="50" cy="50" r="42" fill="none" pathLength={100} stroke={tinte(colores.get(g.nombre))}
              initial={{ strokeDasharray: "0 100", strokeDashoffset: -inicio }}
              animate={{ strokeDasharray: `${Math.max(parte - separa, 0.4)} 100`, strokeDashoffset: -inicio, strokeWidth: resaltado === g.nombre ? 14 : 11, opacity: resaltado && resaltado !== g.nombre ? 0.3 : 1 }}
              transition={{ duration: 0.45, ease: "easeOut" }} className="cursor-pointer"
              onClick={() => onElegir(g.nombre)} onPointerEnter={() => onFoco(g.nombre)} onPointerLeave={() => onFoco(null)} />
          );
        })}
      </svg>
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-8 text-center">
        <span className="max-w-full truncate text-xs text-muted-foreground">{grupo?.nombre ?? "Total"}</span>
        <span className="text-base font-semibold tabular-nums">{formatMoney(grupo?.total ?? total)}</span>
        {grupo && <span className="text-xs text-muted-foreground tabular-nums">{porciento(grupo.total, total)}</span>}
      </div>
    </div>
  );
}

export const porciento = (parte: number, total: number) => {
  const p = total > 0 ? (parte / total) * 100 : 0;
  return p > 0 && p < 1 ? "<1 %" : `${Math.round(p)} %`;
};
