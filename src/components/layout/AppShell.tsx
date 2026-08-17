import { SidebarInset, SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { Separator } from "@/components/ui/separator";
import { AppSidebar } from "@/components/layout/AppSidebar";
import { BottomNav } from "@/components/layout/BottomNav";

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
  return (
    <SidebarProvider className="overflow-x-hidden">
      <AppSidebar />

      <SidebarInset>
        {/* ======= Header movil (<768px): abre el drawer y muestra la marca ======= */}
        <header className="sticky top-0 z-40 flex h-14 items-center gap-3 border-b border-slate-200 bg-white/90 px-4 backdrop-blur-md md:hidden">
          <SidebarTrigger className="h-12 w-12" />
          <Separator orientation="vertical" className="h-5" />
          <span className="truncate text-sm font-semibold text-slate-900">
            Control<span className="text-blue-600">Finanzas</span>
          </span>
        </header>

        {/* ======= Contenido principal ======= */}
        <div className="mx-auto w-full max-w-5xl flex-1 px-4 pb-32 pt-6 sm:px-6 md:pb-10 md:pt-8">
          {children}
        </div>
      </SidebarInset>

      {/* ======= Navegacion inferior flotante (solo movil) ======= */}
      <BottomNav />
    </SidebarProvider>
  );
}