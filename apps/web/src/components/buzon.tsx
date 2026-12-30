import { useState, type ReactNode } from "react";
import { ChevronDown, Copy, Inbox, Loader2, RefreshCw } from "lucide-react";
import { Link } from "react-router";
import { toast } from "sonner";
import { tarjetaDeCuenta, YAPE } from "@cf/shared";

import { Estado } from "@/components/comun";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { apiRequest } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { mensajeError, useBuzon, usePerfil, useRefrescar, useTarjetas } from "@/lib/data";
import type { Buzon } from "@/lib/types";

const REMITENTES = "notificaciones@notificacionesbcp.com.pe OR notificaciones@yape.pe";
const hora = (iso: string) => new Date(iso).toLocaleTimeString("es-PE", { hour: "2-digit", minute: "2-digit" });

/** Avisos del banco que la app lee del correo: la direccion propia del usuario y como reenviarlos. */
export function BuzonCard() {
  const token = useAuth((s) => s.token);
  const correo = usePerfil().data?.email;
  const { data, isError } = useBuzon();
  const { data: tarjetas } = useTarjetas();
  const refrescar = useRefrescar();
  const [leyendo, setLeyendo] = useState(false);
  const leidos = data?.Movimientos ?? [];
  const sinTarjeta = tarjetas ? [...new Set(leidos.flatMap((m) => m.Cuenta ?? []))].filter((c) => !tarjetaDeCuenta(c, tarjetas)) : [];
  const porRegistrar = [...new Set(leidos.flatMap((m) => (m.Tipo === "C" && !m.TransaccionId && m.Tarjeta && m.Tarjeta !== YAPE ? m.Tarjeta : [])))];
  const faltaYape = leidos.some((m) => m.Tarjeta === YAPE && !m.TransaccionId);

  async function leer() {
    setLeyendo(true);
    try {
      const r = await apiRequest<Buzon>("/buzon/leer", { method: "POST", token });
      await refrescar("buzon");
      const nuevos = r.Movimientos.length - leidos.length;
      if (r.Error) toast.error(r.Error);
      else toast.success(nuevos > 0 ? `${nuevos} ${nuevos === 1 ? "aviso nuevo" : "avisos nuevos"} del banco` : "No hay avisos nuevos");
    } catch (err) {
      toast.error(mensajeError(err, "No se pudo leer el correo"));
    } finally {
      setLeyendo(false);
    }
  }

  return (
    <Card role="region" aria-labelledby="buzon" className="entra gap-4 p-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <span aria-hidden="true" className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-accent"><Inbox className="size-5" /></span>
          <div className="min-w-0">
            <h2 id="buzon" className="text-base font-semibold">Avisos de su banco</h2>
            <p className="break-words text-muted-foreground">
              {isError ? "No se pudo consultar."
                : data && !data.Disponible ? "Falta conectar el correo de la app."
                : data?.Error ? data.Error
                : leidos.length ? `${leidos.length} ${leidos.length === 1 ? "movimiento leído" : "movimientos leídos"}${data?.UltimaLectura ? ` · revisado ${hora(data.UltimaLectura)}` : ""}`
                : "Reenvíe aquí los correos del BCP y de Yape y se anotan solos."}
            </p>
          </div>
        </div>
        {data?.Disponible ? (
          <Button variant="outline" className="h-11 px-5" disabled={leyendo} onClick={() => void leer()}>
            {leyendo ? <Loader2 className="animate-spin" /> : <RefreshCw />} Leer ahora
          </Button>
        ) : data && <Estado tono="neutro">Por configurar</Estado>}
      </div>

      {data?.Enlace && /^https:\/\/mail(-settings)?\.google\.com\//.test(data.Enlace) && (
        <div className="flex flex-col gap-3 rounded-xl border border-border p-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm">Gmail pide confirmar el reenvío. Hágalo solo si usted lo pidió.</p>
          <Button asChild className="h-11 px-5"><a href={data.Enlace} target="_blank" rel="noreferrer">Confirmar en Google</a></Button>
        </div>
      )}
      {data?.Direccion && <Copiable etiqueta="Su dirección de reenvío" valor={data.Direccion} />}
      {sinTarjeta.length > 0 && (
        <p className="text-sm">
          ¿De qué tarjeta es la cuenta terminada en {sinTarjeta.join(", ")}? Anótelo al editar su tarjeta de débito en <Link to="/tarjetas" className="font-medium underline underline-offset-4">Tarjetas</Link>.
        </p>
      )}
      {faltaYape && (
        <p className="text-sm">
          Hay yapeos por registrar. Tenga una sola billetera Yape en <Link to="/tarjetas" className="font-medium underline underline-offset-4">Tarjetas</Link> y se anotan solos.
        </p>
      )}
      {porRegistrar.length > 0 && (
        <p className="text-sm">
          Hay compras con la tarjeta terminada en {porRegistrar.join(", ")}, que no está en la app. Agréguela en <Link to="/tarjetas" className="font-medium underline underline-offset-4">Tarjetas</Link> y se registran solas.
        </p>
      )}
      {data?.Anteriores && <ResumenAnteriores a={data.Anteriores} />}
      {!!data?.SinLeer?.length && (
        <div className="text-sm">
          <p className="text-muted-foreground">Correos que la app aún no sabe leer</p>
          <ul className="mt-1 list-disc pl-5">{data.SinLeer.map((s, i) => <li key={i} className="break-words">{s.Asunto}</li>)}</ul>
        </div>
      )}

      {data && (data.Disponible ? (
        <>
        <Pasos titulo="Cómo reenviar los correos desde Gmail">
          <li>En Gmail, en una computadora, abra Configuración, «Reenvío y correo POP/IMAP», y agregue su dirección de reenvío.</li>
          <li>Pulse «Leer ahora»: aparecerá el botón «Confirmar en Google». Ábralo y acepte.</li>
          <li>Recargue Gmail y, en «Filtros y direcciones bloqueadas», cree un filtro con De: <code className="break-all text-foreground">{REMITENTES}</code> y marque «Reenviar a» con esa dirección. No active el reenvío de todo su correo.</li>
        </Pasos>
        <Pasos titulo="Cómo traer los meses anteriores">
          <li>En una computadora, abra Gmail{correo && <> con <span className="break-all text-foreground">{correo}</span></>} y busque: <code className="break-all text-foreground">{`from:(notificacionesbcp.com.pe OR yape.pe) after:${new Date().getFullYear()}/01/01`}</code></li>
          <li>Marque los correos, abra los tres puntos de arriba y elija «Reenviar como archivo adjunto».</li>
          <li>Envíelos a su dirección de reenvío. Si son varias páginas, repita con cada una.</li>
          <li>Pulse «Leer ahora». Lo que ya tenía registrado no se duplica.</li>
        </Pasos>
        </>
      ) : (
        <Pasos titulo="Cómo conectarlo">
          <li>Cree un Gmail solo para la app, active la verificación en dos pasos y cree una contraseña de aplicación.</li>
          <li>
            Agregue estas líneas al archivo <code className="text-foreground">.env</code> del proyecto:
            <pre className="mt-2 overflow-x-auto rounded-lg border border-border bg-card p-3 text-xs text-foreground">{"BUZON_USER=\nBUZON_PASSWORD="}</pre>
          </li>
          <li>Reinicie la app. Aquí aparecerá la dirección de reenvío de cada usuario.</li>
        </Pasos>
      ))}
    </Card>
  );
}

function ResumenAnteriores({ a }: { a: NonNullable<Buzon["Anteriores"]> }) {
  const datos = [["Avisos nuevos", a.Nuevos], ["Avisos que ya se habían leído", a.Repetidos], ["Gastos agregados", a.Gastos], ["Compras que ya estaban registradas", a.YaRegistrados], ["No son del BCP ni de Yape, o no se pudo comprobar", a.SinComprobar]] as const;
  return (
    <div className="text-sm">
      <p className="font-medium">Correos anteriores</p>
      {a.Error && <p role="alert" className="mt-1 text-destructive">{a.Error}</p>}
      <dl className="mt-1 divide-y divide-border">
        {datos.filter(([, n]) => n > 0).map(([texto, n]) => (
          <div key={texto} className="flex justify-between gap-3 py-2"><dt className="text-muted-foreground">{texto}</dt><dd className="shrink-0 font-semibold tabular-nums">{n}</dd></div>
        ))}
      </dl>
    </div>
  );
}

function Pasos({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <details className="group/pasos rounded-xl bg-muted">
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 rounded-xl px-4 font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
        {titulo}
        <ChevronDown className="size-4 shrink-0 transition-transform duration-200 group-open/pasos:rotate-180" aria-hidden="true" />
      </summary>
      <ol className="list-decimal space-y-2 pr-4 pb-4 pl-9 text-muted-foreground">{children}</ol>
    </details>
  );
}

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
        <p className="font-medium break-all tabular-nums">{valor}</p>
      </div>
      <Button variant="outline" size="icon" className="size-11 shrink-0" aria-label={`Copiar: ${etiqueta}`} onClick={() => void copiar()}><Copy /></Button>
    </div>
  );
}
