"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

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
   COMPORTAMIENTO RESPONSIVE AUTOMATICO (cero bugs visuales en movil):
   - Escritorio (>= 768px): sidebar estatica fija. Al hacer click en el rail
     se colapsa a solo iconos (collapsible="icon").
   - Movil (< 768px): se convierte en un Sheet (drawer deslizante con overlay)
     que se abre desde el SidebarTrigger del header movil.
   - Cada item usa size="lg" (h-12 = 48px): zona tactil minima recomendada.
   - El item activo se calcula con usePathname + isNavActive.
============================================================================ */

export function AppSidebar() {
  const pathname = usePathname();
  const { user } = useAuth();

  return (
    <Sidebar collapsible="icon">
      {/* ======= Marca / Logo ======= */}
      <SidebarHeader>
        <div className="flex items-center gap-2 px-2 py-1.5">
          <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-primary text-primary-foreground">
            <svg
              xmlns="http://www.w3.org/2000/svg"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={1.8}
              strokeLinecap="round"
              strokeLinejoin="round"
              className="size-4"
              aria-hidden="true"
            >
              <circle cx="12" cy="12" r="10" />
              <path d="M8.5 8.5a3 3 0 0 1 3-1.5h1a2.5 2.5 0 0 1 0 5h-1a2.5 2.5 0 0 0 0 5h1a3 3 0 0 0 3-1.5" />
              <path d="M12 5.5v13" />
            </svg>
          </span>
          <span className="truncate text-sm font-semibold group-data-[collapsible=icon]:hidden">
            ControlFinanzas
          </span>
        </div>
      </SidebarHeader>

      {/* ======= Menu principal ======= */}
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupLabel>Menu principal</SidebarGroupLabel>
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
            <SidebarMenuButton asChild size="lg" tooltip={user?.nombre ?? "Mi perfil"}>
              <Link href="/perfil">
                <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary text-sm font-semibold text-primary-foreground">
                  {user?.nombre?.charAt(0).toUpperCase() ?? "U"}
                </span>
                <span className="flex min-w-0 flex-1 flex-col text-left">
                  <span className="truncate text-sm font-medium">
                    {user?.nombre ?? "Mi perfil"}
                  </span>
                  <span className="truncate text-xs text-muted-foreground">
                    {user?.email ?? "Ver mi perfil"}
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