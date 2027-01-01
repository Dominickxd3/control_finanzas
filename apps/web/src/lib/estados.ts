/* Los estados de cuenta leidos se guardan en la base: asi se ven igual en cualquier equipo. Las pantallas siguen leyendo de useUI. */
import { useEffect } from "react";
import { deGuardado, paraGuardar, unirEstados, type EstadosGuardados } from "@cf/shared";
import { toast } from "sonner";
import { ApiError, apiRequest } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useEstadosGuardados, useTarjetas } from "@/lib/data";
import { queryClient } from "@/lib/query";
import { useUI } from "@/lib/ui-store";

const vacio = (e: EstadosGuardados) => !e.cierres.length && !e.pagos.length;
const igual = (a: EstadosGuardados, b: EstadosGuardados) => JSON.stringify(unirEstados(a, a)) === JSON.stringify(unirEstados(b, b));
const local = (id: number) => {
  const { estadosTarjeta, lineaEstado } = useUI.getState();
  return paraGuardar(estadosTarjeta[id], lineaEstado[id]);
};

/** true mientras se copia lo de la base: ese cambio no se envia de vuelta */
let copiando = false;
/** Un envio detras de otro, para que gane siempre el ultimo */
let cola: Promise<unknown> = Promise.resolve();
const pendientes = new Set<number>();
/** Envios sin terminar de cada tarjeta: mientras tanto lo de aqui es mas nuevo que lo de la base */
const enCurso = new Map<number, number>();

function enviar(id: number, token: string) {
  pendientes.add(id);
  enCurso.set(id, (enCurso.get(id) ?? 0) + 1);
  cola = cola.then(async () => {
    try {
      if (!pendientes.delete(id)) return; // ya salio con el envio anterior
      await apiRequest(`/estados-tarjeta/${id}`, { method: "PUT", body: local(id), token });
      useUI.setState((s) => ({ estadosEnBase: { ...s.estadosEnBase, [id]: true } }));
    } catch (e) {
      // Sin permiso para el Wallet no hay nada que avisar
      if (!(e instanceof ApiError && e.status === 403)) toast.error("No se pudo guardar el total del banco", { id: "estados-tarjeta", description: "Por ahora solo se ve en este equipo. Vuelva a subir el estado de cuenta más tarde." });
      // Lo de aqui aun no esta en la base: se sumara a ella, no se pierde
      useUI.setState((s) => ({ estadosEnBase: { ...s.estadosEnBase, [id]: false } }));
    } finally {
      enCurso.set(id, enCurso.get(id)! - 1);
    }
    if (!enCurso.get(id)) void queryClient.invalidateQueries({ queryKey: ["estados-tarjeta"] });
  });
}

export function useSincronizarEstados() {
  const token = useAuth((s) => s.token);
  const { data } = useEstadosGuardados();
  const { data: tarjetas } = useTarjetas();

  useEffect(() => {
    if (!token || !data?.Disponible || !tarjetas) return;
    for (const { Id } of tarjetas.filter((t) => t.Tipo === "C")) {
      if (enCurso.get(Id)) continue;
      const [base, aqui] = [data.Tarjetas[Id] ?? { cierres: [], pagos: [] }, local(Id)];
      // La primera vez se suma lo que solo estaba en este navegador
      const final = useUI.getState().estadosEnBase[Id] ? base : unirEstados(base, aqui);
      if (!igual(final, aqui)) {
        const { estado, linea } = deGuardado(final);
        copiando = true;
        useUI.setState((s) => {
          const lineaEstado = { ...s.lineaEstado };
          if (linea) lineaEstado[Id] = linea; else delete lineaEstado[Id];
          return { estadosTarjeta: { ...s.estadosTarjeta, [Id]: estado }, lineaEstado };
        });
        copiando = false;
      }
      if (!igual(final, base)) enviar(Id, token);
      else if (!vacio(base) && !useUI.getState().estadosEnBase[Id]) useUI.setState((s) => ({ estadosEnBase: { ...s.estadosEnBase, [Id]: true } }));
    }
  }, [token, data, tarjetas]);

  // Lo que se importa, retira u olvida aqui se guarda en la base
  const disponible = !!data?.Disponible;
  useEffect(() => {
    if (!token || !disponible) return;
    return useUI.subscribe((s, antes) => {
      if (copiando || (s.estadosTarjeta === antes.estadosTarjeta && s.lineaEstado === antes.lineaEstado)) return;
      const ids = new Set([...Object.keys(s.estadosTarjeta), ...Object.keys(s.lineaEstado), ...Object.keys(antes.lineaEstado)].map(Number));
      for (const id of ids) if (s.estadosTarjeta[id] !== antes.estadosTarjeta[id] || s.lineaEstado[id] !== antes.lineaEstado[id]) enviar(id, token);
    });
  }, [token, disponible]);
}
