import { useMemo } from "react";
import { useAuth } from "@/lib/auth";
import { useAdministracion, useMetas, usePlanMensual, useTarjetas, useTransacciones, useVideos } from "@/lib/data";
import { calcularAvisos, type Aviso } from "@/lib/plan";
import { useCierres, usePagosHechos } from "@/lib/conciliacion";
import { useUI } from "@/lib/ui-store";

/** Avisos vigentes y cuales ya se leyeron (se recuerda en este navegador, por usuario). */
export function useAvisos() {
  const usuario = useAuth((s) => s.user?.id);
  const { data: transacciones, error: falloTx } = useTransacciones();
  const { data: metas } = useMetas();
  const { data: tarjetas, error: falloTarjetas } = useTarjetas();
  const { data: plan } = usePlanMensual();
  const { data: administracion } = useAdministracion();
  const videos = useVideos().data?.Videos;
  const leidos = useUI((s) => s.avisosLeidos);
  const marcar = useUI((s) => s.marcarAvisos);
  const sonados = useUI((s) => s.avisosSonados);
  const sonaron = useUI((s) => s.sonaronAvisos);
  const pagos = usePagosHechos();
  const estados = useCierres();
  const dia = new Date().toDateString(); // al cambiar el dia se recalcula

  const avisos = useMemo(
    () => [
      ...(administracion?.usuarios ?? []).filter((u) => u.Estado === "P").map((u): Aviso => ({
        id: `acceso:${u.Id}`, tipo: "acceso", tono: "alerta", titulo: "Nueva solicitud de acceso", detalle: `${u.Nombre} quiere ingresar.`, a: "/accesos",
      })),
      ...(videos ?? []).filter((v) => !v.Visto || Date.now() - new Date(v.Fecha).getTime() < 30 * 86_400_000).toReversed().map((v): Aviso => ({
        id: `video:${v.Id}`, tipo: "video", tono: "neutro", titulo: "Nuevo video de ayuda", detalle: v.Titulo, a: "/perfil?ver=preferencias",
      })),
      ...calcularAvisos({ transacciones, metas, tarjetas, plan, pagos, estados }, new Date(dia)),
    ],
    [administracion, videos, transacciones, metas, tarjetas, plan, pagos, estados, dia],
  );
  const clave = (id: string) => `${usuario}:${id}`;
  const nuevos = avisos.filter((a) => !leidos.includes(clave(a.id)));
  return {
    nuevos,
    /** Sin movimientos o tarjetas no se sabe si hay pagos por vencer: no se dice que esta al dia */
    fallo: (!transacciones && falloTx) || (!tarjetas && falloTarjetas) || null,
    vistos: avisos.filter((a) => leidos.includes(clave(a.id))),
    /** Claves nuevas que aun no hicieron sonar la campanilla */
    porSonar: nuevos.map((a) => clave(a.id)).filter((c) => !sonados.includes(c)),
    sonaron,
    marcar: (...ids: string[]) => marcar(ids.map(clave)),
  };
}
