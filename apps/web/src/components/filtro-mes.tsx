import { ElegirMes } from "@/components/elegir-mes";
import type { useFiltroMes } from "@/lib/filtro-mes";

export function FiltroMes({ filtro: { anio, clave, nombre, anios, hay, elegir } }: { filtro: ReturnType<typeof useFiltroMes> }) {
  return (
    <ElegirMes valor={clave} texto={nombre || `Todo ${anio}`} anios={anios} hay={hay} className="w-full rounded-full font-medium sm:w-60"
      alElegir={(v) => elegir(v.slice(0, 4), v.slice(5))} todo={(a) => ({ valor: `${a}-`, texto: `Todo ${a}` })} />
  );
}
