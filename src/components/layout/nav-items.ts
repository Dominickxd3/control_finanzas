import type { LucideIcon } from "lucide-react";
import { ArrowRightLeft, Home, Target, User } from "lucide-react";

/* ============================================================================
   CONFIGURACION DE LA NAVEGACION
   ----------------------------------------------------------------------------
   Fuente unica de verdad de las rutas de la app. El AppSidebar (shadcn)
   la consume para pintar el menu en movil (drawer) y escritorio (sidebar).
   Iconos: lucide-react (libreria oficial de shadcn/ui).
============================================================================ */

export type NavItem = {
  /** Ruta interna de Next.js (App Router) */
  href: string;
  /** Etiqueta visible en la navegacion */
  label: string;
  /** Icono lucide asociado */
  icon: LucideIcon;
};

export const NAV_ITEMS: NavItem[] = [
  { href: "/", label: "Inicio", icon: Home },
  { href: "/transacciones", label: "Transacciones", icon: ArrowRightLeft },
  { href: "/ahorros", label: "Ahorros", icon: Target },
  { href: "/perfil", label: "Perfil", icon: User },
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