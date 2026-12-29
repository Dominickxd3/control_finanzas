import { Link, useLocation } from "react-router";
import { TrendingUp, X } from "lucide-react";

import { Sidebar, SidebarContent, SidebarFooter, SidebarHeader, useSidebar } from "@/components/ui/sidebar";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { MenuUsuario } from "@/components/layout/menu-usuario";
import { Campana } from "@/components/layout/campana";
import { isNavActive, type NavItem } from "@/components/layout/nav-items";
import { useAdministracion } from "@/lib/data";
import { usePermisos } from "@/lib/permisos";
import { cn } from "@/lib/utils";

/* ============================================================================
   MENU LATERAL - mismo diseno que RutasGP
   ----------------------------------------------------------------------------
   - Opcion activa en negro, grupos con titulo y zonas tactiles de 44 px.
   - El logo contrae y expande el menu; contraido muestra solo iconos.
   - Pie: usuario con su menu (perfil, tema y salir) y, al lado, la campana.
   - Movil (<768px): panel deslizante que se cierra al elegir una opcion.
============================================================================ */

const FOCO = "outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring";

export function AppSidebar() {
  const { state, isMobile, toggleSidebar, setOpenMobile } = useSidebar();
  const { grupos } = usePermisos();
  const pendientes = useAdministracion().data?.usuarios.filter((u) => u.Estado === "P").length ?? 0;
  const contraido = state === "collapsed" && !isMobile;

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader className={cn("min-h-[72px] flex-row items-center p-3", contraido && "justify-center border-b px-0")}>
        <button
          type="button"
          onClick={toggleSidebar}
          aria-expanded={!contraido}
          aria-label={isMobile ? "Cerrar menú" : contraido ? "Expandir menú" : "Contraer menú"}
          title={contraido ? "Expandir menú" : undefined}
          className={cn("flex min-w-0 items-center gap-3 rounded-lg p-1 text-left", !contraido && "flex-1", FOCO)}
        >
          <span className="flex size-10 shrink-0 items-center justify-center rounded-[10px] bg-sidebar-primary text-sidebar-primary-foreground">
            <TrendingUp className="size-5" aria-hidden="true" />
          </span>
          {!contraido && (
            <span className="flex min-w-0 flex-col whitespace-nowrap">
              <strong className="text-base leading-tight font-bold">ControlFinanzas</strong>
              <span className="text-xs text-muted-foreground">Finanzas personales</span>
            </span>
          )}
        </button>
        {isMobile && (
          <button
            type="button"
            aria-label="Cerrar"
            onClick={() => setOpenMobile(false)}
            className={cn("flex size-11 shrink-0 items-center justify-center rounded-full hover:bg-sidebar-accent", FOCO)}
          >
            <X className="size-5" aria-hidden="true" />
          </button>
        )}
      </SidebarHeader>

      <SidebarContent className={cn("gap-3 px-3 pt-1 pb-3", contraido && "items-center px-0 pt-2")}>
        <nav aria-label="Módulos" className={cn("flex w-full flex-col gap-3", contraido && "w-auto gap-1")}>
          {grupos.map(({ titulo, items }) => (
            <div key={titulo} role="group" aria-label={titulo} className={cn("flex flex-col", contraido ? "gap-1" : "gap-0.5")}>
              {!contraido && (
                <p aria-hidden="true" className="px-3 pt-2 pb-1 text-xs font-semibold text-muted-foreground">
                  {titulo}
                </p>
              )}
              {items.map((item) => (
                <Opcion key={item.href} item={item} cuenta={item.admin ? pendientes : 0} contraido={contraido} onElegir={() => setOpenMobile(false)} />
              ))}
            </div>
          ))}
        </nav>
      </SidebarContent>

      <SidebarFooter className={cn("gap-1 border-t p-3", contraido && "items-center px-0")}>
        <div className={cn("flex w-full items-center gap-1", contraido && "w-auto flex-col")}>
          {contraido && <Campana lado="right" separacion={18} />}
          <MenuUsuario contraido={contraido} movil={isMobile} onElegir={() => setOpenMobile(false)} />
          {!contraido && <Campana lado={isMobile ? "top" : "right"} separacion={isMobile ? 8 : 22} onElegir={() => setOpenMobile(false)} />}
        </div>
      </SidebarFooter>
    </Sidebar>
  );
}

function Opcion({ item, cuenta, contraido, onElegir }: { item: NavItem; cuenta: number; contraido: boolean; onElegir: () => void }) {
  const { pathname } = useLocation();
  const activa = isNavActive(pathname, item.href);
  const Icono = item.icon;
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Link
          to={item.href}
          onClick={onElegir}
          aria-current={activa ? "page" : undefined}
          aria-label={cuenta ? `${item.label}: ${cuenta} por revisar` : contraido ? item.label : undefined}
          className={cn(
            "relative flex items-center gap-3 text-sm font-medium transition-colors duration-150",
            contraido ? "size-10 justify-center rounded-[10px]" : "min-h-11 rounded-lg px-3",
            activa ? "bg-card font-semibold text-foreground shadow-xs ring-1 ring-foreground/25 ring-inset" : "hover:bg-sidebar-accent",
            FOCO,
            "focus-visible:ring-offset-2 focus-visible:ring-offset-sidebar",
          )}
        >
          <Icono className="size-[18px] shrink-0" aria-hidden="true" />
          {!contraido && <span className="truncate">{item.label}</span>}
          {cuenta > 0 && (
            <span aria-hidden="true" className={cn("flex h-5 min-w-5 items-center justify-center rounded-full bg-[#b91c1c] px-1.5 text-[11px] font-semibold text-white tabular-nums", contraido ? "absolute -top-1 -right-1" : "ml-auto")}>
              {cuenta}
            </span>
          )}
        </Link>
      </TooltipTrigger>
      <TooltipContent side="right" hidden={!contraido}>
        {item.label}
      </TooltipContent>
    </Tooltip>
  );
}
