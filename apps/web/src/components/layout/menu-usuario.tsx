import { ChevronRight, LogOut, Moon, Sun, User } from "lucide-react";
import { DropdownMenu } from "radix-ui";
import { useNavigate } from "react-router";

import { useAuth } from "@/lib/auth";
import { cerrarSesion } from "@/lib/cerrar-sesion";
import { usePerfil } from "@/lib/data";
import { useUI } from "@/lib/ui-store";
import { texto } from "@/components/layout/texto-menu";
import { cn } from "@/lib/utils";

const ITEM = "flex min-h-[42px] cursor-pointer items-center gap-2.5 rounded-[9px] px-2.5 text-sm outline-none";

/** Usuario con su menu: al costado en escritorio, hacia arriba en movil. */
export function MenuUsuario({ contraido, movil, onElegir }: { contraido: boolean; movil: boolean; onElegir: () => void }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const { tema, alternarTema } = useUI();
  const perfil = usePerfil().data; // al dia si cambio su nombre o correo; lo guardado al ingresar puede ser anterior
  const nombre = perfil?.nombre ?? user?.nombre ?? "Usuario";
  const email = perfil?.email ?? user?.email;
  const palabras = nombre.split(" ").filter(Boolean);
  const iniciales = palabras.slice(0, 2).map((p) => p[0].toUpperCase()).join("");

  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger
        aria-label={`Menú de ${nombre}`}
        className={cn(
          "group/usuario flex h-11 w-full min-w-0 items-center gap-2.5 rounded-full px-0.5 text-left outline-none hover:bg-sidebar-accent focus-visible:ring-2 focus-visible:ring-sidebar-ring",
        )}
      >
        <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-sidebar-primary text-[13px] font-semibold text-sidebar-primary-foreground">
          {iniciales}
        </span>
        <span className={cn("flex min-w-0 flex-1 items-center gap-2.5 pr-2", texto(contraido))}>
          <span className="flex min-w-0 flex-1 flex-col leading-snug">
            <strong className="truncate text-sm font-semibold" title={nombre}>{palabras[0]}</strong>
            <span className="truncate text-xs text-muted-foreground" title={email}>{email}</span>
          </span>
          <ChevronRight className={cn("size-3.5 shrink-0 text-muted-foreground", movil && "-rotate-90")} aria-hidden="true" />
        </span>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          side={movil ? "top" : "right"}
          align={movil ? "start" : "end"}
          sideOffset={movil ? 8 : contraido ? 20 : 68}
          collisionPadding={12}
          className="z-[60] w-[230px] rounded-[14px] border border-border bg-popover p-1.5 text-popover-foreground shadow-[0_12px_32px_rgb(0_0_0/0.12)] data-[state=open]:animate-in data-[state=open]:fade-in-0"
        >
          <DropdownMenu.Item className={`${ITEM} focus:bg-accent`} onSelect={() => { onElegir(); navigate("/perfil"); }}>
            <User className="size-4" aria-hidden="true" /> Mi perfil
          </DropdownMenu.Item>
          <DropdownMenu.Item className={`${ITEM} focus:bg-accent`} onSelect={alternarTema}>
            {tema === "claro" ? <Moon className="size-4" aria-hidden="true" /> : <Sun className="size-4" aria-hidden="true" />}
            {tema === "claro" ? "Modo oscuro" : "Modo claro"}
          </DropdownMenu.Item>
          <DropdownMenu.Separator className="mx-2 my-1.5 h-px bg-border" />
          <DropdownMenu.Item className={`${ITEM} text-destructive focus:bg-destructive/10`} onSelect={() => { onElegir(); void cerrarSesion(); }}>
            <LogOut className="size-4" aria-hidden="true" /> Cerrar sesión
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
