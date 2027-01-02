import { useEffect, useState } from "react";
import { Bell, BellOff, Volume2, VolumeX } from "lucide-react";
import { Popover } from "radix-ui";
import { Link } from "react-router";
import { FilaAviso } from "@/components/layout/fila-aviso";
import { AVISOS } from "@/components/layout/nav-items";
import { useAvisos } from "@/lib/avisos";
import { sonar } from "@/lib/sonido";
import { useUI } from "@/lib/ui-store";
import { cn } from "@/lib/utils";

type CampanaProps = { className?: string; lado: "top" | "right" | "bottom"; separacion?: number };

/** Campana con su panel: muestra los avisos ahi mismo, sin salir de la pantalla. Al cerrarlo quedan leidos. */
export function Campana({ className = "", lado, separacion = 10 }: CampanaProps) {
  const { nuevos, vistos, marcar, fallo } = useAvisos();
  const { sonido, setSonido } = useUI();
  const [abierto, setAbierto] = useState(false);
  const n = nuevos.length;

  function cambiar(abrir: boolean) {
    setAbierto(abrir);
    if (!abrir && n > 0) marcar(...nuevos.map((a) => a.id));
  }
  function elegir() {
    cambiar(false);
  }

  return (
    <Popover.Root open={abierto} onOpenChange={cambiar}>
      <Popover.Trigger
        title="Notificaciones"
        aria-label={n ? `Notificaciones: ${n} sin leer` : "Notificaciones"}
        className={cn(
          "relative flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-lg transition-colors outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring data-[state=open]:bg-muted",
          className,
        )}
      >
        <Bell key={n} className={cn("size-5", n > 0 && "campana-agita")} aria-hidden="true" />
        {n > 0 && (
          <span aria-hidden="true" className="absolute top-0 right-0 flex h-5 min-w-5 items-center justify-center rounded-full bg-[#b91c1c] px-1 text-[11px] font-semibold text-white tabular-nums">
            {n > 9 ? "9+" : n}
          </span>
        )}
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          side={lado}
          align="end"
          sideOffset={separacion}
          collisionPadding={12}
          aria-label="Notificaciones"
          onOpenAutoFocus={(e) => e.preventDefault()}
          className="z-[60] flex max-h-(--radix-popover-content-available-height) w-[min(380px,calc(100vw-24px))] flex-col overflow-hidden rounded-[14px] border border-border bg-popover text-popover-foreground shadow-[0_12px_32px_rgb(0_0_0/0.12)] outline-none data-[state=open]:animate-in data-[state=open]:fade-in-0"
        >
          <header className="flex shrink-0 items-center gap-2.5 border-b border-border py-1.5 pr-2 pl-4">
            <strong className="text-sm font-semibold">Notificaciones</strong>
            <span className="flex-1 text-xs text-muted-foreground">{n ? `${n} sin leer` : fallo ? "Sin revisar" : "Está al día"}</span>
            <button
              type="button"
              aria-label={sonido ? "Silenciar los avisos" : "Activar el sonido"}
              title={sonido ? "Silenciar" : "Activar sonido"}
              onClick={() => { setSonido(!sonido); if (!sonido) sonar(); }}
              className="flex size-11 cursor-pointer items-center justify-center rounded-full outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
            >
              {sonido ? <Volume2 className="size-4" aria-hidden="true" /> : <VolumeX className="size-4" aria-hidden="true" />}
            </button>
          </header>
          {n + vistos.length === 0 ? (
            <p className="flex flex-col items-center gap-2 px-4 py-8 text-center text-sm text-muted-foreground">
              <BellOff className="size-7" aria-hidden="true" /> {fallo ? "No se pudieron revisar sus avisos. Intente más tarde." : "Aquí verá sus pagos por vencer, su límite de gasto y sus metas."}
            </p>
          ) : (
            <ul className="max-h-[min(440px,60dvh)] divide-y divide-border overflow-y-auto">
              {nuevos.map((a) => <li key={a.id}><FilaAviso aviso={a} onAbrir={elegir} /></li>)}
              {vistos.map((a) => <li key={a.id}><FilaAviso aviso={a} leida onAbrir={elegir} /></li>)}
            </ul>
          )}
          <Link to={AVISOS} onClick={elegir} className="flex h-11 shrink-0 items-center justify-center border-t border-border text-sm font-semibold outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset">
            Ver todas
          </Link>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

/** Suena una vez por cada tanda de avisos nuevos; no repite los que ya sonaron. Va montado una sola vez. */
export function SonidoAvisos() {
  const { porSonar, sonaron } = useAvisos();
  const claves = porSonar.join("|");
  useEffect(() => {
    if (!claves) return;
    // Los datos llegan por partes: se espera un momento para sonar una sola vez
    const reloj = window.setTimeout(() => {
      sonar(() => useUI.getState().sonido);
      sonaron(claves.split("|"));
    }, 800);
    return () => window.clearTimeout(reloj);
  }, [claves, sonaron]);
  return null;
}
