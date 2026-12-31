import { Link, useLocation } from "react-router";
import { X } from "lucide-react";

import { Sidebar, SidebarContent, SidebarFooter, SidebarHeader, useSidebar } from "@/components/ui/sidebar";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Nombre, Simbolo } from "@/components/logo";
import { MenuUsuario } from "@/components/layout/menu-usuario";
import { Campana } from "@/components/layout/campana";
import { isNavActive, type NavItem } from "@/components/layout/nav-items";
import { useAdministracion } from "@/lib/data";
import { usePermisos } from "@/lib/permisos";
import { RITMO, texto } from "@/components/layout/texto-menu";
import { cn } from "@/lib/utils";

/* ============================================================================
   MENU LATERAL - mismo diseno que RutasGP
   ----------------------------------------------------------------------------
   - Opcion activa en negro, grupos con titulo y zonas tactiles de 44 px.
   - El logo contrae y expande el menu; contraido muestra solo iconos.
   - Los iconos quedan a 32 px del borde en los dos estados: solo cambia el
     ancho y los textos se desvanecen, sin quitarlos, para que nada salte.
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
      <SidebarHeader className={"min-h-[72px] flex-row items-center overflow-hidden p-3"}>
        <button
          type="button"
          onClick={toggleSidebar}
          aria-expanded={!contraido}
          aria-label={isMobile ? "Cerrar menú" : contraido ? "Expandir menú" : "Contraer menú"}
          title={contraido ? "Expandir menú" : undefined}
          className={cn("flex min-w-0 flex-1 items-center gap-3 rounded-[10px] text-left focus-visible:ring-inset", FOCO)}
        >
          <Simbolo className="size-10 shrink-0 p-0.5" />
          <span className={cn("flex min-w-0 flex-col", texto(contraido))}>
            <Nombre className="text-lg leading-tight" />
            <span className="text-xs text-muted-foreground">Tu dinero, bajo control</span>
          </span>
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

      <SidebarContent className={"overflow-x-hidden px-3 pt-1 pb-3"}>
        <nav aria-label="Módulos" className={"flex w-full flex-col gap-3"}>
          {grupos.map(({ titulo, items }) => (
            <div key={titulo} role="group" aria-label={titulo} className={"flex flex-col gap-0.5"}>
              <p aria-hidden="true" className={cn("shrink-0 px-3 pt-2 text-xs font-semibold text-muted-foreground", texto(contraido), "transition-[opacity,visibility,height]", contraido ? "h-0 pt-0" : "h-7")}>
                {titulo}
              </p>
              {items.map((item) => (
                <Opcion key={item.href} item={item} cuenta={item.admin ? pendientes : 0} contraido={contraido} onElegir={() => setOpenMobile(false)} />
              ))}
            </div>
          ))}
        </nav>
      </SidebarContent>

      <SidebarFooter className="border-t p-3">
        {/* Al contraer, la campana sube y el usuario se queda en su sitio */}
        <div className={cn("relative transition-[padding]", RITMO, contraido ? "pt-12" : "pr-12")}>
          <MenuUsuario contraido={contraido} movil={isMobile} onElegir={() => setOpenMobile(false)} />
          <div className={cn("absolute -right-0.5 bottom-0 transition-[bottom]", RITMO, contraido && "bottom-12")}>
            <Campana lado={isMobile ? "top" : "right"} separacion={isMobile ? 8 : 20} onElegir={() => setOpenMobile(false)} />
          </div>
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
            "relative flex min-h-11 items-center gap-3 rounded-[10px] px-[11px] text-sm font-medium transition-colors duration-150",
            activa ? "bg-card font-semibold text-foreground shadow-xs ring-1 ring-foreground/25 ring-inset" : "hover:bg-sidebar-accent",
            FOCO,
            "focus-visible:ring-offset-2 focus-visible:ring-offset-sidebar",
          )}
        >
          <Icono className="size-[18px] shrink-0" aria-hidden="true" />
          <span className={cn("min-w-0 flex-1", texto(contraido))}>{item.label}</span>
          {cuenta > 0 && (
            <span aria-hidden="true" className={cn("flex h-5 min-w-5 items-center justify-center rounded-full bg-[#b91c1c] px-1.5 text-[11px] font-semibold text-white tabular-nums", contraido && "absolute -top-1 -right-1")}>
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
