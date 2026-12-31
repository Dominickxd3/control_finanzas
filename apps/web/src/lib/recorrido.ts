/* Recorrido por el menu con Driver.js: resalta cada seccion y dice para que sirve. Se descarga solo al usarlo. */
import { NAV_GRUPOS } from "@/components/layout/nav-items";

const PARA_QUE: Record<string, string> = {
  "/tarjetas": "Sus tarjetas y billeteras: cuánto usó y cuándo paga.",
  "/transacciones": "Sus gastos e ingresos. También puede subir aquí su estado de cuenta.",
  "/ahorros": "Lo que quiere comprar y cuánto lleva guardado.",
  "/boletas": "Sus boletas de pago y lo que recibe cada mes.",
  "/reportes": "En qué se va su dinero, mes a mes.",
};

const visible = (selector: string) => [...document.querySelectorAll<HTMLElement>(selector)].find((e) => e.offsetParent !== null && e.getBoundingClientRect().width > 0);

export async function verRecorrido() {
  const [{ driver }] = await Promise.all([import("driver.js"), import("driver.js/dist/driver.css")]);
  const nombre = (href: string) => NAV_GRUPOS.flatMap((g) => g.items).find((i) => i.href === href)?.label;
  // Solo lo que esta persona ve en su pantalla: en el celular y sin permiso hay menos
  const pasos = [
    ...Object.entries(PARA_QUE).map(([href, texto]) => ({ element: visible(`nav a[href="${href}"]`), title: nombre(href), description: texto })),
    { element: visible('button[aria-label^="Notificaciones"]'), title: "Notificaciones", description: "Le avisa de pagos por vencer y de su límite de gasto." },
    { element: visible('[data-slot="sidebar"] button[aria-label^="Menú de"], nav a[href="/perfil"]'), title: "Mi perfil", description: "Su seguridad, sus preferencias y el vínculo con su correo." },
  ].flatMap(({ element, title, description }) => (element ? [{ element, popover: { title, description } }] : []));
  driver({
    steps: pasos,
    popoverClass: "recorrido",
    showProgress: true,
    progressText: "{{current}} de {{total}}",
    nextBtnText: "Siguiente",
    prevBtnText: "Atrás",
    doneBtnText: "Listo",
    stagePadding: 4,
    stageRadius: 12,
    animate: !window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    onPopoverRender: ({ closeButton }) => closeButton.setAttribute("aria-label", "Saltar recorrido"),
  }).drive();
}
