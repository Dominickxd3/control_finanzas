import type { CSSProperties } from "react";
import { SidebarInset, SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { Separator } from "@/components/ui/separator";
import { AppSidebar } from "@/components/layout/AppSidebar";
import { BottomNav } from "@/components/layout/BottomNav";
import { Campana } from "@/components/layout/campana";
import { BotonTema } from "@/components/layout/boton-tema";
import { useUI } from "@/lib/ui-store";

const ANCHOS = { "--sidebar-width": "248px", "--sidebar-width-icon": "64px" } as CSSProperties;

/* ============================================================================
   APPELLADO PRINCIPAL (AppShell) - shell con shadcn/ui Sidebar
   ----------------------------------------------------------------------------
   Estructura:
     [AppSidebar]  -> escritorio (>=768px): sidebar fija;  movil: drawer Sheet
     [SidebarInset]-> contenido principal + header movil con SidebarTrigger
     [BottomNav]   -> navegacion inferior flotante solo en movil (md:hidden)

   MOVIL SIN BUGS VISUALES:
   - useIsMobile (<768px) del propio shadcn decide drawer vs sidebar fija.
   - Header movil sticky con trigger de 48x48px (h-12 w-12) - zona tactil
     minima recomendada para el pulgar.
   - overflow-x-hidden en el SidebarProvider: nada desborda horizontalmente.
   - pb (padding-bottom) generoso en el contenido para que el BottomNav
     flotante nunca tape el ultimo elemento.
============================================================================ */

export default function AppShell({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const { menuAbierto, setMenuAbierto } = useUI();
  return (
    <SidebarProvider open={menuAbierto} onOpenChange={setMenuAbierto} style={ANCHOS} className="overflow-x-clip">
      <AppSidebar />

      <SidebarInset>
        {/* ======= Header movil (<768px): abre el drawer y muestra la marca ======= */}
        <header className="sticky top-0 z-40 flex h-14 items-center gap-3 border-b border-border bg-card/90 px-4 backdrop-blur-md md:hidden">
          <SidebarTrigger className="h-12 w-12" aria-label="Abrir menú" />
          <Separator orientation="vertical" className="h-5 data-[orientation=vertical]:self-center" />
          <span className="truncate text-sm font-semibold text-foreground">
            Control<span className="text-primary">Finanzas</span>
          </span>
          <Campana lado="bottom" className="ml-auto" />
          <BotonTema className="-ml-2 [&>span]:sr-only" />
        </header>

        {/* ======= Contenido principal ======= */}
        <div className="flex w-full flex-1 flex-col px-4 pb-32 pt-4 sm:px-6 md:pb-6">
          {children}
        </div>
      </SidebarInset>

      {/* ======= Navegacion inferior flotante (solo movil) ======= */}
      <BottomNav />
    </SidebarProvider>
  );
}