import { SidebarInset, SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { Separator } from "@/components/ui/separator";
import { AppSidebar } from "@/components/layout/AppSidebar";

/* ============================================================================
   APPELLADO PRINCIPAL (AppShell) - shell con shadcn/ui Sidebar
   ----------------------------------------------------------------------------
   Estructura:
     [AppSidebar]  -> escritorio (>=768px): sidebar fija;  movil: drawer Sheet
     [SidebarInset]-> contenido principal + header movil con SidebarTrigger

   MOVIL SIN BUGS VISUALES:
   - useIsMobile (<768px) del propio shadcn decide drawer vs sidebar fija.
   - Header movil sticky con trigger de 48x48px (h-12 w-12) - zona tactil
     minima recomendada para el pulgar.
   - overflow-x-hidden en el SidebarProvider: nada desborda horizontalmente.
   - Content tiene padding generoso (pb-10) para que nada quede oculto.
============================================================================ */

export default function AppShell({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <SidebarProvider className="overflow-x-hidden">
      <AppSidebar />

      <SidebarInset>
        {/* ======= Header movil (<768px): abre el drawer y muestra la marca ======= */}
        <header className="sticky top-0 z-40 flex h-14 items-center gap-3 border-b bg-sidebar px-4 md:hidden">
          <SidebarTrigger className="h-12 w-12" />
          <Separator orientation="vertical" className="h-5" />
          <span className="truncate text-sm font-semibold">
            Control<span className="text-muted-foreground">Finanzas</span>
          </span>
        </header>

        {/* ======= Contenido principal ======= */}
        <div className="mx-auto w-full max-w-5xl flex-1 px-4 pb-10 pt-6 sm:px-6 md:pt-8">
          {children}
        </div>
      </SidebarInset>
    </SidebarProvider>
  );
}