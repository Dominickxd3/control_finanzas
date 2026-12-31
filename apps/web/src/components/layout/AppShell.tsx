import type { CSSProperties } from "react";
import { SidebarInset, SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { Separator } from "@/components/ui/separator";
import { AppSidebar } from "@/components/layout/AppSidebar";
import { BottomNav } from "@/components/layout/BottomNav";
import { Campana } from "@/components/layout/campana";
import { BotonTema } from "@/components/layout/boton-tema";
import { Nombre, Simbolo } from "@/components/logo";
import { useUI } from "@/lib/ui-store";

const ANCHOS = { "--sidebar-width": "calc(248px + env(safe-area-inset-left))", "--sidebar-width-icon": "calc(64px + env(safe-area-inset-left))" } as CSSProperties;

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

      <SidebarInset className="min-w-0">
        {/* ======= Header movil (<768px): abre el drawer y muestra la marca ======= */}
        <header className="sticky top-0 z-40 flex h-[calc(3.5rem+env(safe-area-inset-top))] items-center gap-3 max-[359px]:gap-1 border-b border-border bg-card/90 pt-[env(safe-area-inset-top)] pr-[max(1rem,env(safe-area-inset-right))] pl-[max(1rem,env(safe-area-inset-left))] backdrop-blur-md md:hidden">
          <SidebarTrigger className="h-12 w-12" aria-label="Abrir menú" />
          <Separator orientation="vertical" className="h-5 max-[359px]:hidden data-[orientation=vertical]:self-center" />
          <span className="flex min-w-0 items-center gap-2">
            <Simbolo className="size-7 shrink-0" />
            <Nombre className="truncate text-sm" />
          </span>
          <Campana lado="bottom" className="ml-auto" />
          <BotonTema className="-ml-2 [&>span]:sr-only" />
        </header>

        {/* ======= Contenido principal ======= */}
        <div className="flex w-full flex-1 flex-col pt-4 pr-[max(1rem,env(safe-area-inset-right))] pb-[calc(8rem+env(safe-area-inset-bottom))] pl-[max(1rem,env(safe-area-inset-left))] sm:pr-[max(1.5rem,env(safe-area-inset-right))] sm:pl-[max(1.5rem,env(safe-area-inset-left))] md:pt-[calc(1rem+env(safe-area-inset-top))] md:pb-[calc(1.5rem+env(safe-area-inset-bottom))] md:pl-6">
          {children}
        </div>
      </SidebarInset>

      {/* ======= Navegacion inferior flotante (solo movil) ======= */}
      <BottomNav />
    </SidebarProvider>
  );
}