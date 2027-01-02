import type { CSSProperties } from "react";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { AppSidebar } from "@/components/layout/AppSidebar";
import { BottomNav } from "@/components/layout/BottomNav";
import { AvisoSoporte } from "@/components/layout/aviso-soporte";
import { soporte } from "@/lib/soporte-activo";
import { Campana } from "@/components/layout/campana";
import { BotonTema } from "@/components/layout/boton-tema";
import { Nombre, Simbolo } from "@/components/logo";
import { cn } from "@/lib/utils";
import { useUI } from "@/lib/ui-store";

const ANCHOS = { "--sidebar-width": "calc(248px + env(safe-area-inset-left))", "--sidebar-width-icon": "calc(64px + env(safe-area-inset-left))" } as CSSProperties;

/* ============================================================================
   APPELLADO PRINCIPAL (AppShell) - shell con shadcn/ui Sidebar
   ----------------------------------------------------------------------------
   Estructura:
     [AppSidebar]  -> escritorio (>=768px): sidebar fija;  en movil no hay
     [SidebarInset]-> contenido principal + header movil
     [BottomNav]   -> menu del movil, con todas las secciones (md:hidden)

   MOVIL SIN BUGS VISUALES:
   - Un solo menu: el de abajo. El lateral es solo de escritorio.
   - overflow-x-hidden en el SidebarProvider: nada desborda horizontalmente.
   - pb (padding-bottom) generoso en el contenido para que el BottomNav
     nunca tape el ultimo elemento.
============================================================================ */

export default function AppShell({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const { menuAbierto, setMenuAbierto } = useUI();
  return (
    <SidebarProvider open={menuAbierto} onOpenChange={setMenuAbierto} style={ANCHOS} className="overflow-x-clip">
      <AppSidebar />

      <SidebarInset className="min-w-0">
        {/* ======= Header movil (<768px): la marca, los avisos y el tema ======= */}
        <div className="sticky top-0 z-40">
        <AvisoSoporte />
        <header className={cn("flex h-[calc(3.5rem+env(safe-area-inset-top))] items-center gap-3 max-[359px]:gap-1 border-b border-border bg-card/90 pt-[env(safe-area-inset-top)] pr-[max(1rem,env(safe-area-inset-right))] pl-[max(1rem,env(safe-area-inset-left))] backdrop-blur-md md:hidden", soporte && "h-14 pt-0")}>
          <span className="flex min-w-0 items-center gap-2">
            <Simbolo className="size-7 shrink-0" />
            <Nombre className="truncate text-sm" />
          </span>
          <Campana lado="bottom" className="ml-auto" />
          <BotonTema className="-ml-2 [&>span]:sr-only" />
        </header>
        </div>

        {/* ======= Contenido principal ======= */}
        <div className="flex w-full flex-1 flex-col pt-4 pr-[max(1rem,env(safe-area-inset-right))] pb-[calc(5.5rem+env(safe-area-inset-bottom))] pl-[max(1rem,env(safe-area-inset-left))] sm:pr-[max(1.5rem,env(safe-area-inset-right))] sm:pl-[max(1.5rem,env(safe-area-inset-left))] md:pt-[calc(1rem+env(safe-area-inset-top))] md:pb-[calc(1.5rem+env(safe-area-inset-bottom))] md:pl-6">
          {children}
        </div>
      </SidebarInset>

      {/* ======= Navegacion inferior (solo movil) ======= */}
      <BottomNav />
    </SidebarProvider>
  );
}