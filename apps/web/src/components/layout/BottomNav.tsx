import { useRef, useState } from "react";
import { ChevronRight, Ellipsis, X, type LucideIcon } from "lucide-react";
import { Dialog } from "radix-ui";
import { Link, useLocation } from "react-router";

import { cn } from "@/lib/utils";
import { isNavActive } from "@/components/layout/nav-items";
import { useAdministracion } from "@/lib/data";
import { usePermisos } from "@/lib/permisos";

/* Menu del movil: el unico, con todas las secciones. Cuatro a la vista y el resto en "Mas".
   Va pegado al borde, de lado a lado y con fondo solido: en el iPhone la barra de Safari flota debajo y toma ese
   mismo color, asi no queda un hueco ni una sombra cortada. El ::after tapa lo que asome debajo de la barra. */

const OPCION = "flex min-h-12 flex-1 flex-col items-center justify-center gap-0.5 rounded-xl px-1 text-[11px] font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring";
const color = (activa: boolean) => (activa ? "font-semibold text-foreground" : "text-muted-foreground hover:text-foreground");

function Icono({ icon: Dibujo, activa, aviso }: { icon: LucideIcon; activa: boolean; aviso?: boolean }) {
  return (
    <span className={cn("relative flex h-7 w-12 items-center justify-center rounded-full transition-colors", activa && "bg-muted text-foreground")}>
      <Dibujo className="size-5" aria-hidden="true" />
      {aviso && <span aria-hidden="true" className="absolute top-0.5 right-2.5 size-2 rounded-full bg-[#b91c1c]" />}
    </span>
  );
}

export function BottomNav() {
  const { pathname } = useLocation();
  const { movil, mas } = usePermisos();
  const pendientes = useAdministracion().data?.usuarios.filter((u) => u.Estado === "P").length ?? 0;
  const [abierto, setAbierto] = useState(false);
  const boton = useRef<HTMLButtonElement>(null);
  const cerrar = () => setAbierto(false);

  return (
    <>
      {/* Con "Mas" abierto sigue a la vista y se puede tocar */}
      <nav
        aria-label="Navegacion principal"
        className="pointer-events-auto fixed inset-x-0 bottom-0 z-50 flex items-center justify-between gap-1 border-t border-border bg-card after:absolute after:inset-x-0 after:top-full after:h-24 after:bg-card pt-1.5 pr-[max(0.5rem,env(safe-area-inset-right))] pb-[max(0.375rem,env(safe-area-inset-bottom))] pl-[max(0.5rem,env(safe-area-inset-left))] md:hidden"
      >
        {movil.map(({ href, label, short, icon }) => {
          const activa = isNavActive(pathname, href);
          return (
            <Link key={href} to={href} onClick={cerrar} aria-current={activa ? "page" : undefined} aria-label={label} className={cn(OPCION, color(activa && !abierto))}>
              <Icono icon={icon} activa={activa && !abierto} />
              {short}
            </Link>
          );
        })}
        <button
          ref={boton}
          type="button"
          aria-label={pendientes ? `Más opciones: ${pendientes} por revisar` : "Más opciones"}
          aria-haspopup="dialog"
          aria-expanded={abierto}
          onClick={() => setAbierto((a) => !a)}
          className={cn(OPCION, color(abierto || mas.some((i) => isNavActive(pathname, i.href))))}
        >
          <Icono icon={Ellipsis} activa={abierto || mas.some((i) => isNavActive(pathname, i.href))} aviso={pendientes > 0} />
          Más
        </button>
      </nav>

      <Dialog.Root open={abierto} onOpenChange={setAbierto}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-[45] bg-black/40 duration-150 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0 md:hidden" />
          <Dialog.Content
            aria-describedby={undefined}
            // El boton "Mas" ya abre y cierra: sin esto, tocarlo la cerraria y la volveria a abrir
            onInteractOutside={(e) => { if (boton.current?.contains(e.target as Node)) e.preventDefault(); }}
            onCloseAutoFocus={(e) => { e.preventDefault(); boton.current?.focus({ preventScroll: true }); }}
            className="fixed inset-x-0 bottom-0 z-[46] max-h-[85dvh] overflow-y-auto rounded-t-2xl border-t border-border bg-card pt-2 pr-[max(1.25rem,env(safe-area-inset-right))] pb-[calc(4rem+max(0.375rem,env(safe-area-inset-bottom)))] pl-[max(1.25rem,env(safe-area-inset-left))] outline-none duration-200 data-[state=closed]:animate-out data-[state=closed]:slide-out-to-bottom-10 data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:slide-in-from-bottom-10 data-[state=open]:fade-in-0 md:hidden"
          >
            <div className="flex items-center justify-between">
              <Dialog.Title className="text-lg font-semibold">Más opciones</Dialog.Title>
              <Dialog.Close aria-label="Cerrar" className="-mr-2.5 flex size-11 items-center justify-center rounded-full outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring">
                <X className="size-5" aria-hidden="true" />
              </Dialog.Close>
            </div>
            <ul className="divide-y divide-border">
              {mas.map(({ href, label, detalle, icon: Dibujo, admin }) => {
                const activa = isNavActive(pathname, href);
                return (
                  <li key={href}>
                    <Link to={href} onClick={cerrar} aria-current={activa ? "page" : undefined} className="flex min-h-[60px] items-center gap-3.5 rounded-lg py-2 outline-none focus-visible:ring-2 focus-visible:ring-ring">
                      <span className={cn("flex size-10 shrink-0 items-center justify-center rounded-xl bg-muted", activa && "bg-primary text-primary-foreground")}>
                        <Dibujo className="size-5" aria-hidden="true" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-[15px] font-semibold">{label}</span>
                        {detalle && <span className="block text-xs text-muted-foreground">{detalle}</span>}
                      </span>
                      {admin && pendientes > 0 && (
                        <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-[#b91c1c] px-1.5 text-[11px] font-semibold text-white tabular-nums">
                          {pendientes}<span className="sr-only"> por revisar</span>
                        </span>
                      )}
                      <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                    </Link>
                  </li>
                );
              })}
            </ul>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </>
  );
}
