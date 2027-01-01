/* Recorrido por el menu con Driver.js: resalta cada seccion y dice para que sirve. Se descarga solo al usarlo. */
import { useEffect, useRef } from "react";

import { NAV_GRUPOS } from "@/components/layout/nav-items";
import { useAuth } from "@/lib/auth";
import { usePerfil, useTarjetas, useTransacciones } from "@/lib/data";
import { usePermisos } from "@/lib/permisos";
import { useUI } from "@/lib/ui-store";

const PARA_QUE: Record<string, string> = {
  "/tarjetas": "Sus tarjetas y billeteras: cuánto usó y cuándo paga.",
  "/transacciones": "Sus gastos e ingresos. También puede subir aquí su estado de cuenta.",
  "/ahorros": "Lo que quiere comprar y cuánto lleva guardado.",
  "/boletas": "Sus boletas de pago y lo que recibe cada mes.",
  "/reportes": "En qué se va su dinero, mes a mes.",
};

const visible = (selector: string) => [...document.querySelectorAll<HTMLElement>(selector)].find((e) => e.offsetParent !== null && e.getBoundingClientRect().width > 0);

/** Termina cuando la persona lo completa o lo salta */
export async function verRecorrido() {
  const [{ driver }] = await Promise.all([import("driver.js"), import("driver.js/dist/driver.css")]);
  const nombre = (href: string) => NAV_GRUPOS.flatMap((g) => g.items).find((i) => i.href === href)?.label;
  // Solo lo que esta persona ve en su pantalla: en el celular y sin permiso hay menos
  const pasos = [
    ...Object.entries(PARA_QUE).map(([href, texto]) => ({ element: visible(`nav a[href="${href}"]`), title: nombre(href), description: texto })),
    { element: visible('button[aria-label^="Notificaciones"]'), title: "Notificaciones", description: "Le avisa de pagos por vencer y de su límite de gasto." },
    { element: visible('[data-slot="sidebar"] button[aria-label^="Menú de"]'), title: "Mi perfil", description: "Su seguridad, sus preferencias y el vínculo con su correo." },
    { element: visible('nav button[aria-label^="Más opciones"]'), title: "Más", description: "Aquí está lo demás: sus boletas, sus reportes y su perfil." }, // solo en el celular
  ].flatMap(({ element, title, description }) => (element ? [{ element, popover: { title, description } }] : []));
  if (!pasos.length) return;
  await new Promise<void>((listo) => driver({
    steps: pasos,
    popoverClass: "recorrido",
    showProgress: true,
    progressText: "{{current}} de {{total}}",
    nextBtnText: "Siguiente",
    prevBtnText: "Atrás",
    doneBtnText: "Listo",
    // Un toque fuera del globo no lo cierra ni cambia de pagina
    overlayClickBehavior: "none",
    disableActiveInteraction: true,
    onDestroyed: () => listo(),
    stagePadding: 4,
    stageRadius: 12,
    animate: !window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    onPopoverRender: ({ closeButton }) => closeButton.setAttribute("aria-label", "Saltar recorrido"),
  }).drive());
}

/** Persona nueva que aun no vio el recorrido. Mientras no se sepa, tambien es verdadero: las demas ventanas esperan. */
export function useRecorridoPendiente() {
  const id = useAuth((s) => s.user?.id) ?? 0;
  const visto = useUI((s) => !!s.recorridoVisto[id]);
  const transacciones = useTransacciones();
  const tarjetas = useTarjetas();
  const { puede } = usePermisos();
  if (visto) return false;
  if (transacciones.isLoading || tarjetas.isLoading) return true;
  // Sin permiso no llegan datos: esa seccion no dice si es nueva
  const vacio = (lista: unknown[] | undefined, ruta: string) => (lista ? lista.length === 0 : !puede(ruta));
  return vacio(transacciones.data, "/transacciones") && vacio(tarjetas.data, "/tarjetas");
}

/** La primera vez sale solo. Se da por visto al terminarlo: si recarga a la mitad, vuelve a salir. */
export function RecorridoInicial() {
  const id = useAuth((s) => s.user?.id) ?? 0;
  const pendiente = useRecorridoPendiente();
  const { isLoading } = useTransacciones();
  const { isLoading: cargando } = useTarjetas();
  const perfil = !!usePerfil().data; // dice que secciones ve
  const marcar = useUI((s) => s.vioRecorrido);
  const iniciado = useRef(0);
  const listo = pendiente && perfil && !isLoading && !cargando;
  useEffect(() => {
    if (!listo || !id || iniciado.current === id) return;
    iniciado.current = id;
    void verRecorrido().then(() => marcar(id), () => { iniciado.current = 0; });
  }, [listo, id, marcar]);
  return null;
}
