import type { LucideIcon } from "lucide-react";
import { ArrowRightLeft, LayoutGrid, Target, User } from "lucide-react";

/* ============================================================================
   CONFIGURACION DE LA NAVEGACION
   ----------------------------------------------------------------------------
   Fuente unica de verdad de las rutas de la app. El AppSidebar (shadcn)
   y el BottomNav movil la consumen para pintar el menu.
   `short` es la etiqueta abreviada para la barra inferior del movil.
============================================================================ */

export type NavItem = {
  /** Ruta interna de Next.js (App Router) */
  href: string;
  /** Etiqueta visible en la navegacion */
  label: string;
  /** Etiqueta abreviada (barra inferior movil) */
  short: string;
  /** Icono lucide asociado */
  icon: LucideIcon;
};

export const NAV_ITEMS: NavItem[] = [
  { href: "/", label: "Vision General", short: "Inicio", icon: LayoutGrid },
  { href: "/transacciones", label: "Transacciones", short: "Movimientos", icon: ArrowRightLeft },
  { href: "/ahorros", label: "Metas de Ahorro", short: "Metas", icon: Target },
  { href: "/perfil", label: "Ajustes de Perfil", short: "Perfil", icon: User },
];

/**
 * Determina si una ruta esta activa.
 * - "/" solo es activa con coincidencia exacta (evita marcar Inicio en todo).
 * - El resto activa cuando la ruta actual arranca con el href (sub-rutas).
 */
export function isNavActive(pathname: string, href: string): boolean {
  if (href === "/") return pathname === href;
  return pathname.startsWith(href);
}