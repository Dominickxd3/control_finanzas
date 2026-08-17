"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { TrendingUp } from "lucide-react";

import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
} from "@/components/ui/sidebar";
import { useAuth } from "@/lib/auth-context";
import { NAV_ITEMS, isNavActive } from "@/components/layout/nav-items";

/* ============================================================================
   APP SIDEBAR (shadcn/ui - componente oficial Sidebar)
   ----------------------------------------------------------------------------
   Estilo "Dashboard Financiero SaaS": fondo blanco, logo azul con subtitulo
   "Pro Dashboard", grupos de navegacion con item activo en pastilla azul,
   footer con el usuario actual.
   COMPORTAMIENTO RESPONSIVE AUTOMATICO (cero bugs visuales en movil):
   - Escritorio (>= 768px): sidebar estatica fija, colapsable a iconos.
   - Movil (< 768px): se convierte en un Sheet (drawer) desde el trigger.
============================================================================ */

export function AppSidebar() {
  const pathname = usePathname();
  const { user } = useAuth();

  return (
    <Sidebar collapsible="icon">
      {/* ======= Marca / Logo + subtitulo "Pro Dashboard" ======= */}
      <SidebarHeader>
        <div className="flex items-center gap-3 px-2 py-1.5">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-blue-600 text-white shadow-md shadow-blue-600/20">
            <TrendingUp className="size-5" aria-hidden="true" />
          </span>
          <span className="flex min-w-0 flex-col group-data-[collapsible=icon]:hidden">
            <span className="truncate text-base font-extrabold leading-none tracking-tight text-slate-900">
              Control<span className="text-blue-600">Finanzas</span>
            </span>
            <span className="mt-1 text-[10px] font-semibold uppercase tracking-widest text-slate-400">
              Pro Dashboard
            </span>
          </span>
        </div>
      </SidebarHeader>

      {/* ======= Navegacion ======= */}
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupLabel className="text-[10px] font-bold uppercase tracking-widest text-slate-400">
            Navegacion
          </SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {NAV_ITEMS.map(({ href, label, icon: Icon }) => {
                const active = isNavActive(pathname, href);
                return (
                  <SidebarMenuItem key={href}>
                    <SidebarMenuButton
                      asChild
                      isActive={active}
                      size="lg"
                      tooltip={label}
                    >
                      <Link href={href} aria-current={active ? "page" : undefined}>
                        <Icon className="shrink-0" />
                        <span>{label}</span>
                      </Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                );
              })}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>

      {/* ======= Pie: usuario actual (redirige a /perfil) ======= */}
      <SidebarFooter>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton
              asChild
              size="lg"
              className="rounded-xl transition-colors hover:bg-slate-100"
              tooltip={user?.nombre ?? "Mi perfil"}
            >
              <Link href="/perfil">
                <span className="relative shrink-0">
                  <span className="flex size-9 items-center justify-center rounded-xl bg-blue-600 text-sm font-bold text-white shadow-sm">
                    {user?.nombre?.slice(0, 2).toUpperCase() ?? "U"}
                  </span>
                  <span className="absolute -bottom-0.5 -right-0.5 size-2.5 rounded-full border-2 border-white bg-emerald-500" />
                </span>
                <span className="flex min-w-0 flex-1 flex-col text-left">
                  <span className="truncate text-xs font-bold text-slate-900">
                    {user?.nombre ?? "Usuario"}
                  </span>
                  <span className="truncate text-[11px] text-slate-500">
                    {user?.email ?? "Mi perfil"}
                  </span>
                </span>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>

      {/* Rail para colapsar/expandir en escritorio */}
      <SidebarRail />
    </Sidebar>
  );
}