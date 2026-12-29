import { Link } from "react-router";
import { useLocation } from "react-router";

import { cn } from "@/lib/utils";
import { isNavActive } from "@/components/layout/nav-items";
import { usePermisos } from "@/lib/permisos";

/* ============================================================================
   BOTTOM NAV FLOTANTE (solo movil)
   ----------------------------------------------------------------------------
   Barra inferior estilo "Dashboard Financiero SaaS":
   - fixed bottom-4 inset-x-4 rounded-2xl bg-card/90 backdrop-blur-lg,
     borde slate-200 y sombra elevada. Flota sobre el contenido.
   - Solo visible <768px (md:hidden); en escritorio manda el AppSidebar.
   - Item activo: pastilla azul (bg-primary text-primary-foreground).
============================================================================ */

export function BottomNav() {
  const { pathname } = useLocation();
  const { movil } = usePermisos();

  return (
    <nav
      aria-label="Navegacion principal"
      className="fixed inset-x-4 bottom-4 z-50 flex items-center justify-between gap-1 rounded-2xl border border-border bg-card/90 px-2 py-2 shadow-2xl shadow-slate-900/10 backdrop-blur-lg md:hidden"
    >
      {movil.map(({ href, label, short, icon: Icon }) => {
        const active = isNavActive(pathname, href);
        return (
          <Link
            key={href}
            to={href}
            aria-current={active ? "page" : undefined}
            aria-label={label}
            className={cn(
              "flex min-h-12 flex-1 flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1 text-[10px] font-medium transition-colors",
              active
                ? "text-primary"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            <span
              className={cn(
                "flex size-8 items-center justify-center rounded-lg transition-colors",
                active
                  ? "bg-primary text-primary-foreground shadow-sm shadow-slate-900/20"
                  : "text-muted-foreground",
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