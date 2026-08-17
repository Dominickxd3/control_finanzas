"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { cn } from "@/lib/utils";
import { NAV_ITEMS, isNavActive } from "@/components/layout/nav-items";

/* ============================================================================
   BOTTOM NAV FLOTANTE (solo movil)
   ----------------------------------------------------------------------------
   Barra inferior estilo "Dashboard Financiero SaaS":
   - fixed bottom-4 inset-x-4 rounded-2xl bg-white/90 backdrop-blur-lg,
     borde slate-200 y sombra elevada. Flota sobre el contenido.
   - Solo visible <768px (md:hidden); en escritorio manda el AppSidebar.
   - Item activo: pastilla azul (bg-blue-600 text-white).
============================================================================ */

export function BottomNav() {
  const pathname = usePathname();

  return (
    <nav
      aria-label="Navegacion principal"
      className="fixed inset-x-4 bottom-4 z-50 flex items-center justify-between gap-1 rounded-2xl border border-slate-200/90 bg-white/90 px-2 py-2 shadow-2xl shadow-slate-900/10 backdrop-blur-lg md:hidden"
    >
      {NAV_ITEMS.map(({ href, label, short, icon: Icon }) => {
        const active = isNavActive(pathname, href);
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            aria-label={label}
            className={cn(
              "flex min-h-12 flex-1 flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1 text-[10px] font-medium transition-colors",
              active
                ? "text-blue-700"
                : "text-slate-500 hover:text-slate-900",
            )}
          >
            <span
              className={cn(
                "flex size-8 items-center justify-center rounded-lg transition-colors",
                active
                  ? "bg-blue-600 text-white shadow-sm shadow-blue-600/30"
                  : "text-slate-400",
              )}
            >
              <Icon className="size-5" aria-hidden="true" />
            </span>
            {short}
          </Link>
        );
      })}
    </nav>
  );
}