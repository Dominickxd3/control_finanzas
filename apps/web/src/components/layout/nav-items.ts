import type { Modulo } from "@cf/shared";
import type { LucideIcon } from "lucide-react";
import { ArrowRightLeft, ChartColumn, CreditCard, FileText, LayoutGrid, PiggyBank, ShieldCheck, User } from "lucide-react";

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
  /** Un administrador puede quitarselo a una persona */
  modulo?: Modulo;
  /** Solo la ve un administrador */
  admin?: boolean;
};

/** Fuera del menu: se abre con la campana, junto al usuario (y en el encabezado del movil) */
export const AVISOS = "/notificaciones";

/** En escritorio se abre desde el usuario, al pie del menu; en el movil, desde la barra inferior */
const PERFIL: NavItem = { href: "/perfil", label: "Mi perfil", short: "Perfil", icon: User };

/** Menu lateral, agrupado como en los demas sistemas */
export const NAV_GRUPOS: { titulo: string; items: NavItem[] }[] = [
  { titulo: "General", items: [{ href: "/", label: "Inicio", short: "Inicio", icon: LayoutGrid }] },
  {
    titulo: "Finanzas",
    items: [
      { href: "/tarjetas", label: "Wallet", short: "Wallet", icon: CreditCard, modulo: "tarjetas" },
      { href: "/transacciones", label: "Transacciones", short: "Movimientos", icon: ArrowRightLeft, modulo: "transacciones" },
      { href: "/ahorros", label: "Metas de Ahorro", short: "Metas", icon: PiggyBank, modulo: "metas-ahorro" },
      { href: "/boletas", label: "Mis Boletas", short: "Boletas", icon: FileText, modulo: "boletas" },
      { href: "/reportes", label: "Reportes", short: "Reportes", icon: ChartColumn, modulo: "reportes" },
    ],
  },
  { titulo: "Administración", items: [{ href: "/accesos", label: "Control de Accesos", short: "Accesos", icon: ShieldCheck, admin: true }] },
];

/** Barra inferior del movil: caben cinco; lo demas se abre desde el menu lateral */
const EN_MOVIL = ["/", "/tarjetas", "/transacciones", "/ahorros"];
export const NAV_MOVIL: NavItem[] = [...NAV_GRUPOS.flatMap((g) => g.items).filter((i) => EN_MOVIL.includes(i.href)), PERFIL];

/**
 * Determina si una ruta esta activa.
 * - "/" solo es activa con coincidencia exacta (evita marcar Inicio en todo).
 * - El resto activa cuando la ruta actual arranca con el href (sub-rutas).
 */
export function isNavActive(pathname: string, href: string): boolean {
  if (href === "/") return pathname === href;
  return pathname.startsWith(href);
}