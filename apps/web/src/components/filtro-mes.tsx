import type { useFiltroMes } from "@/lib/filtro-mes";

const SELECTOR = "h-11 min-w-0 flex-1 rounded-full border border-border bg-card px-4 text-base font-medium outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 md:text-sm";

export function FiltroMes({ filtro: { anio, mes, anios, meses, elegir } }: { filtro: ReturnType<typeof useFiltroMes> }) {
  return (
    <div className="flex gap-2 sm:w-80">
      <select aria-label="Mes" value={mes} onChange={(e) => elegir(anio, e.target.value)} className={SELECTOR}>
        <option value="">Todos los meses</option>
        {meses.map((m) => <option key={m.valor} value={m.valor}>{m.nombre}</option>)}
      </select>
      <select aria-label="Año" value={anio} onChange={(e) => elegir(e.target.value, mes)} className={`${SELECTOR} max-w-28`}>
        {anios.map((a) => <option key={a}>{a}</option>)}
      </select>
    </div>
  );
}
