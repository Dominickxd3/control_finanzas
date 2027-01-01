/* Cuando sale el recorrido. Lo que se ve esta en components/recorrido.tsx y los datos ficticios en lib/ejemplo.ts. */
import { useEffect, useRef } from "react";

import { useAuth } from "@/lib/auth";
import { useBoletas, useMetas, usePerfil, useTarjetas, useTransacciones } from "@/lib/data";
import { useEjemplo } from "@/lib/ejemplo-activo";
import { usePermisos } from "@/lib/permisos";
import { useUI } from "@/lib/ui-store";

export function verRecorrido() {
  const { periodo, tarjetaPredeterminada } = useUI.getState();
  useEjemplo.setState({ activo: true, antes: { periodo, tarjetaPredeterminada } });
}

/** Persona nueva, sin nada registrado, que aun no vio el recorrido. Mientras no se sepa, tambien es verdadero: las demas ventanas esperan. */
export function useRecorridoPendiente() {
  const id = useAuth((s) => s.user?.id) ?? 0;
  const activo = useEjemplo((s) => s.activo);
  const visto = useUI((s) => !!s.recorridoVisto[id]);
  const { puede } = usePermisos();
  const listas = [[useTransacciones(), "/transacciones"], [useTarjetas(), "/tarjetas"], [useMetas(), "/ahorros"], [useBoletas(), "/boletas"]] as const;
  if (activo) return true;
  if (visto) return false;
  if (listas.some(([q]) => q.isLoading)) return true;
  // Sin permiso no llegan datos: esa seccion no dice si es nueva
  return listas.every(([q, ruta]) => (q.data ? q.data.length === 0 : !puede(ruta)));
}

/** La primera vez sale solo. Se da por visto al terminarlo o saltarlo: si recarga a la mitad, vuelve a salir. */
export function RecorridoInicial() {
  const id = useAuth((s) => s.user?.id) ?? 0;
  const pendiente = useRecorridoPendiente();
  const cargando = [useTransacciones().isLoading, useTarjetas().isLoading, useMetas().isLoading, useBoletas().isLoading].some(Boolean);
  const perfil = !!usePerfil().data; // dice que secciones ve
  const iniciado = useRef(0);
  const listo = pendiente && perfil && !cargando;
  useEffect(() => {
    if (!listo || !id || iniciado.current === id) return;
    iniciado.current = id;
    verRecorrido();
  }, [listo, id]);
  return null;
}
