import type { CSSProperties } from "react";
import { BellOff, CheckCheck, Volume2, VolumeX } from "lucide-react";

import { Encabezado } from "@/components/comun";
import { FilaAviso } from "@/components/layout/fila-aviso";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useAvisos } from "@/lib/avisos";
import { mensajeError, useRefrescar, useTransacciones } from "@/lib/data";
import type { Aviso } from "@/lib/plan";
import { sonar } from "@/lib/sonido";
import { useUI } from "@/lib/ui-store";

/* PAGINA: NOTIFICACIONES - se calculan con los datos del usuario; no se guardan en la base. */

export default function NotificacionesPage() {
  const { nuevos, vistos, marcar, fallo } = useAvisos();
  const { isLoading } = useTransacciones();
  const refrescar = useRefrescar();
  const { sonido, setSonido } = useUI();

  function alternarSonido() {
    setSonido(!sonido);
    if (!sonido) sonar(); // muestra como suena
  }
  return (
    <div className="flex w-full max-w-3xl flex-col gap-4">
      <Encabezado
        ancha
        titulo="Notificaciones"
        detalle={isLoading ? "Cargando…" : nuevos.length ? `${nuevos.length} sin leer` : fallo ? undefined : "Está al día"}
        accion={
          <div className="flex flex-wrap gap-2 max-sm:*:flex-1">
            <Button variant="outline" className="h-11 px-4" aria-pressed={sonido} onClick={alternarSonido}>
              {sonido ? <Volume2 /> : <VolumeX />} Sonido {sonido ? "activado" : "apagado"}
            </Button>
            {nuevos.length > 0 && (
              <Button variant="outline" className="h-11 px-4" onClick={() => marcar(...nuevos.map((a) => a.id))}>
                <CheckCheck /> Marcar todas como leídas
              </Button>
            )}
          </div>
        }
      />
      {fallo && (
        <Card className="items-center gap-3 p-6 text-center">
          <p role="alert" className="text-destructive">{mensajeError(fallo, "No se pudieron revisar sus avisos")}</p>
          <Button className="h-11 px-5" onClick={() => void refrescar()}>Reintentar</Button>
        </Card>
      )}
      {isLoading ? (
        <Skeleton className="h-40 w-full rounded-xl" />
      ) : nuevos.length + vistos.length === 0 ? !fallo && (
        <Card className="entra items-center gap-3 p-10 text-center text-muted-foreground">
          <BellOff className="size-10" aria-hidden="true" />
          Sin avisos. Aquí verá sus pagos por vencer, su límite de gasto y sus metas.
        </Card>
      ) : (
        <>
          <Lista titulo="Nuevas" avisos={nuevos} alAbrir={marcar} />
          <Lista titulo="Leídas" avisos={vistos} leidas />
        </>
      )}
    </div>
  );
}

function Lista({ titulo, avisos, leidas, alAbrir }: { titulo: string; avisos: Aviso[]; leidas?: boolean; alAbrir?: (id: string) => void }) {
  if (avisos.length === 0) return null;
  return (
    <section aria-label={titulo} className="flex flex-col gap-2">
      <h2 className="text-sm font-semibold text-muted-foreground">{titulo}</h2>
      <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
        {avisos.map((a, i) => (
          <li key={a.id} className="entra" style={{ "--i": i } as CSSProperties}>
            <FilaAviso aviso={a} leida={leidas} onAbrir={() => alAbrir?.(a.id)} />
          </li>
        ))}
      </ul>
    </section>
  );
}
