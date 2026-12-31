import { useEffect, useState, type ReactNode } from "react";
import { CircleCheck, Clock, Copy, ExternalLink, Loader2, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { YAPE } from "@cf/shared";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { formatDate } from "@/lib/format";
import type { Buzon } from "@/lib/types";

/* Guia para que Gmail reenvie los avisos del BCP y de Yape al correo de la app. */

/** Solo estas direcciones: por otras el banco puede mandar claves, que no deben reenviarse */
const REMITENTES = "notificaciones@notificacionesbcp.com.pe OR notificaciones@yape.pe";
const GMAIL = "https://mail.google.com/mail/u/0/";

/** La pagina de Google donde se autoriza el reenvio; null si no es de Google */
export const enlaceGoogle = (b?: Buzon) => (b?.Enlace && /^https:\/\/mail(-settings)?\.google\.com\//.test(b.Enlace) ? b.Enlace : null);

/** Cuantos avisos llegaron de cada uno y cuando fue el ultimo */
export function Fuentes({ movimientos }: { movimientos: Buzon["Movimientos"] }) {
  const deYape = movimientos.filter((m) => m.Tarjeta === YAPE);
  const fuentes = [["BCP", movimientos.filter((m) => m.Tarjeta !== YAPE)], ["Yape", deYape]] as const;
  return (
    <ul className="divide-y divide-border rounded-xl border border-border">
      {fuentes.map(([nombre, lista]) => (
        <li key={nombre} className="flex min-h-12 items-center gap-3 px-4 py-2">
          {lista.length ? <CircleCheck className="size-4 shrink-0 text-positivo" aria-hidden="true" /> : <Clock className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />}
          <span className="flex-1 font-medium">{nombre}</span>
          <span className="text-right text-sm text-muted-foreground tabular-nums">
            {lista.length ? `${lista.length} ${lista.length === 1 ? "aviso" : "avisos"} · último ${formatDate(lista.reduce((u, m) => (m.Fecha > u ? m.Fecha : u), lista[0].Fecha))}` : "Aún no llega ninguno"}
          </span>
        </li>
      ))}
    </ul>
  );
}

export function GuiaBuzon({ open, onOpenChange, buzon, correo, leyendo, onLeer }: {
  open: boolean;
  onOpenChange: (abierta: boolean) => void;
  buzon: Buzon;
  /** El Gmail con el que entra a la app */
  correo?: string;
  leyendo: boolean;
  onLeer: () => void;
}) {
  const [paso, setPaso] = useState(0);
  const enlace = enlaceGoogle(buzon);
  useEffect(() => {
    if (open) setPaso(enlace ? 1 : 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- solo al abrir: despues la persona avanza sola
  }, [open]);

  const direccion = buzon.Direccion ?? "";
  const revisar = (texto: string) => (
    <Button type="button" variant="outline" className="h-11 w-full" disabled={leyendo} onClick={onLeer}>
      {leyendo ? <Loader2 className="animate-spin" /> : <RefreshCw />} {texto}
    </Button>
  );
  const pasos: { titulo: string; contenido: ReactNode }[] = [
    {
      titulo: "Agregue su dirección en Gmail",
      contenido: (
        <>
          <Copiable etiqueta="Su dirección de reenvío" valor={direccion} />
          <Abrir a="#settings/fwdandpop">Abrir reenvío en Gmail</Abrir>
          <Lista>
            <li>Entre con el Gmail donde le llegan los avisos del banco.</li>
            <li>Pulse «Agregar una dirección de reenvío» y pegue la dirección.</li>
            <li>Pulse «Siguiente», «Continuar» y «Aceptar».</li>
          </Lista>
        </>
      ),
    },
    {
      titulo: "Confirme en Google",
      contenido: enlace ? (
        <>
          <p>Llegó la confirmación. Ábrala, pulse «Confirmar» y vuelva aquí.</p>
          <Button asChild className="h-11 w-full"><a href={enlace} target="_blank" rel="noreferrer"><ExternalLink /> Confirmar en Google</a></Button>
          <p className="text-sm text-muted-foreground">Hágalo solo si usted acaba de agregar la dirección.</p>
        </>
      ) : (
        <>
          <p>{buzon.Movimientos.length ? "Ya le llegan avisos, así que su dirección está confirmada. Puede seguir." : "Google envía una confirmación a la app. Suele tardar menos de un minuto y el botón aparece aquí solo."}</p>
          {!buzon.Movimientos.length && revisar("Buscar la confirmación")}
        </>
      ),
    },
    {
      titulo: "Cree el filtro",
      contenido: (
        <>
          <Copiable etiqueta="Correos del BCP y de Yape" valor={REMITENTES} />
          <Abrir a="#settings/filters">Abrir filtros en Gmail</Abrir>
          <Lista>
            <li>Si Gmail ya estaba abierto, recárguelo.</li>
            <li>Pulse «Crear un filtro» y pegue lo copiado en «De».</li>
            <li>Pulse «Crear filtro», marque «Reenviar a» y elija su dirección.</li>
            <li>Pulse «Crear filtro» otra vez.</li>
          </Lista>
          <p className="text-sm text-muted-foreground">Así solo se reenvían esos avisos, no todo su correo.</p>
        </>
      ),
    },
    {
      titulo: "Traiga los meses anteriores (opcional)",
      contenido: (
        <>
          <Copiable etiqueta="Búsqueda para Gmail" valor={`from:(notificacionesbcp.com.pe OR yape.pe) after:${new Date().getFullYear()}/01/01`} />
          <Lista>
            <li>Péguela en el buscador de Gmail{correo && <> de <span className="break-all">{correo}</span></>}.</li>
            <li>Marque los correos, abra los tres puntos de arriba y elija «Reenviar como archivo adjunto».</li>
            <li>Envíelos a su dirección de reenvío. Si son varias páginas, repita con cada una.</li>
          </Lista>
          <Copiable etiqueta="Su dirección de reenvío" valor={direccion} />
        </>
      ),
    },
    {
      titulo: "Compruebe que funciona",
      contenido: (
        <>
          <Fuentes movimientos={buzon.Movimientos} />
          {revisar("Leer ahora")}
          <p className="text-sm text-muted-foreground">Los avisos nuevos se registran solos al llegar. Si falta alguno, revise que el BCP o Yape se lo envíe a su Gmail.</p>
        </>
      ),
    },
  ];
  const { titulo, contenido } = pasos[paso];
  const ultimo = paso === pasos.length - 1;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-seguro overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogDescription className="pr-8">Paso {paso + 1} de {pasos.length} · En una computadora</DialogDescription>
          <DialogTitle>{titulo}</DialogTitle>
        </DialogHeader>
        <div role="progressbar" aria-label="Avance de la guía" aria-valuemin={1} aria-valuemax={pasos.length} aria-valuenow={paso + 1} className="flex gap-1.5">
          {pasos.map((p, i) => <span key={p.titulo} className={`h-1.5 flex-1 rounded-full transition-colors ${i <= paso ? "bg-primary" : "bg-border"}`} />)}
        </div>
        <div className="flex min-w-0 flex-col gap-4">{contenido}</div>
        <DialogFooter className="gap-2 sm:gap-2">
          {paso > 0 && <Button type="button" variant="outline" className="h-12 sm:flex-1" onClick={() => setPaso(paso - 1)}>Atrás</Button>}
          <Button type="button" className="h-12 sm:flex-1" onClick={() => (ultimo ? onOpenChange(false) : setPaso(paso + 1))}>{ultimo ? "Listo" : "Siguiente"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

const Lista = ({ children }: { children: ReactNode }) => <ol className="list-decimal space-y-2 pl-5 marker:font-semibold">{children}</ol>;

const Abrir = ({ a, children }: { a: string; children: ReactNode }) => (
  <Button asChild variant="outline" className="h-11 w-full"><a href={GMAIL + a} target="_blank" rel="noreferrer"><ExternalLink /> {children}</a></Button>
);

function Copiable({ etiqueta, valor }: { etiqueta: string; valor: string }) {
  async function copiar() {
    try {
      await navigator.clipboard.writeText(valor);
      toast.success("Copiado");
    } catch {
      toast.error("No se pudo copiar. Selecciónelo y cópielo.");
    }
  }
  return (
    <div className="flex items-center justify-between gap-3 rounded-xl border border-border py-2 pr-2 pl-4">
      <div className="min-w-0">
        <p className="text-xs text-muted-foreground">{etiqueta}</p>
        <p className="text-sm font-medium break-all tabular-nums">{valor}</p>
      </div>
      <Button type="button" variant="outline" className="h-11 shrink-0 px-4" aria-label={`Copiar: ${etiqueta}`} onClick={() => void copiar()}><Copy /> <span className="max-sm:sr-only">Copiar</span></Button>
    </div>
  );
}
