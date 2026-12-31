import { useState, type ReactNode } from "react";
import { ChevronDown, Inbox, Loader2, RefreshCw } from "lucide-react";
import { Link } from "react-router";
import { toast } from "sonner";
import { tarjetaDeCuenta, YAPE } from "@cf/shared";

import { Estado } from "@/components/comun";
import { enlaceGoogle, Fuentes, GuiaBuzon } from "@/components/guia-buzon";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { apiRequest } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { mensajeError, useBuzon, usePerfil, useRefrescar, useTarjetas } from "@/lib/data";
import type { Buzon } from "@/lib/types";

const hora = (iso: string) => new Date(iso).toLocaleTimeString("es-PE", { hour: "2-digit", minute: "2-digit" });

/** Avisos del banco que la app lee del correo: si estan llegando, lo que falta resolver y la guia para vincularlo. */
export function BuzonCard() {
  const token = useAuth((s) => s.token);
  const correo = usePerfil().data?.email;
  const { data, isError } = useBuzon();
  const { data: tarjetas } = useTarjetas();
  const refrescar = useRefrescar();
  const [leyendo, setLeyendo] = useState(false);
  const [guia, setGuia] = useState(false);
  const leidos = data?.Movimientos ?? [];
  const sinTarjeta = tarjetas ? [...new Set(leidos.flatMap((m) => m.Cuenta ?? []))].filter((c) => !tarjetaDeCuenta(c, tarjetas)) : [];
  const porRegistrar = [...new Set(leidos.flatMap((m) => (m.Tipo === "C" && !m.TransaccionId && m.Tarjeta && m.Tarjeta !== YAPE ? m.Tarjeta : [])))];
  const faltaYape = leidos.some((m) => m.Tarjeta === YAPE && !m.TransaccionId);

  const enlace = enlaceGoogle(data);
  /** Los que se repiten van una vez, con su cantidad */
  const sinLeer = new Map<string, number>();
  for (const { Asunto } of data?.SinLeer ?? []) sinLeer.set(Asunto, (sinLeer.get(Asunto) ?? 0) + 1);
  const a = data?.Anteriores;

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
      {/* Si no caben al lado del texto, los botones bajan y ocupan el ancho */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex min-w-0 flex-[999_1_17rem] items-center gap-3">
          <span aria-hidden="true" className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-accent"><Inbox className="size-5" /></span>
          <div className="min-w-0">
            <h2 id="buzon" className="text-base font-semibold">Avisos de su banco</h2>
            <p className="break-words text-muted-foreground">
              {isError ? "No se pudo consultar."
                : data && !data.Disponible ? "Falta conectar el correo de la app."
                : data?.Error ? data.Error
                : leidos.length ? `Se registran solos${data?.UltimaLectura ? ` · revisado ${hora(data.UltimaLectura)}` : ""}`
                : "Vincule su Gmail y los avisos del BCP y de Yape se registran solos."}
            </p>
          </div>
        </div>
        {data?.Disponible ? (
          <div className="flex grow gap-2 *:flex-1">
            {leidos.length > 0 && (
              <Button variant="outline" className="h-11 px-5" disabled={leyendo} onClick={() => void leer()}>
                {leyendo ? <Loader2 className="animate-spin" /> : <RefreshCw />} Leer ahora
              </Button>
            )}
            <Button variant={leidos.length ? "outline" : "default"} className="h-11 px-5" onClick={() => setGuia(true)}>{leidos.length ? "Ver guía" : "Vincular mi correo"}</Button>
          </div>
        ) : data && <Estado tono="neutro">Por configurar</Estado>}
      </div>

      {leidos.length > 0 && <Fuentes movimientos={leidos} />}
      {enlace && (
        <Pendiente texto="Gmail pide confirmar el reenvío. Hágalo solo si usted lo pidió.">
          <Button asChild className="h-11 px-5"><a href={enlace} target="_blank" rel="noreferrer">Confirmar en Google</a></Button>
        </Pendiente>
      )}
      {sinTarjeta.length > 0 && <Pendiente texto={`¿De qué tarjeta de débito es la cuenta terminada en ${sinTarjeta.join(", ")}?`}><IrATarjetas>Anotarla en su tarjeta</IrATarjetas></Pendiente>}
      {faltaYape && <Pendiente texto="Hay yapeos por registrar. Se anotan solos cuando tenga una sola billetera Yape."><IrATarjetas>Ver billeteras</IrATarjetas></Pendiente>}
      {porRegistrar.length > 0 && <Pendiente texto={`Hay compras con la tarjeta terminada en ${porRegistrar.join(", ")}, que no está en la app.`}><IrATarjetas>Agregar tarjeta</IrATarjetas></Pendiente>}
      {/* Si todo ya se habia leido no hay nada que contar */}
      {a && (a.Error || a.Nuevos + a.Gastos + a.YaRegistrados + a.SinComprobar > 0) && <ResumenAnteriores a={a} />}
      {sinLeer.size > 0 && (
        <Pasos titulo={`Correos que no se registraron (${data?.SinLeer.length})`}>
          {[...sinLeer].map(([asunto, n]) => <li key={asunto} className="break-words">{asunto}{n > 1 && ` (${n})`}</li>)}
        </Pasos>
      )}
      {data?.Disponible && <GuiaBuzon open={guia} onOpenChange={setGuia} buzon={data} correo={correo} leyendo={leyendo} onLeer={() => void leer()} />}

      {data && !data.Disponible && (
        <Pasos titulo="Cómo conectarlo">
          <li>Cree un Gmail solo para la app, active la verificación en dos pasos y cree una contraseña de aplicación.</li>
          <li>
            Agregue estas líneas al archivo <code className="text-foreground">.env</code> del proyecto:
            <pre className="mt-2 overflow-x-auto rounded-lg border border-border bg-card p-3 text-xs text-foreground">{"BUZON_USER=\nBUZON_PASSWORD="}</pre>
          </li>
          <li>Reinicie la app. Aquí aparecerá la dirección de reenvío de cada usuario.</li>
        </Pasos>
      )}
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

/** Algo por resolver, con el boton que lo resuelve */
function Pendiente({ texto, children }: { texto: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-3 rounded-xl border border-border p-4 sm:flex-row sm:items-center sm:justify-between">
      <p className="min-w-0 text-sm">{texto}</p>
      {children}
    </div>
  );
}

const IrATarjetas = ({ children }: { children: ReactNode }) => <Button asChild variant="outline" className="h-11 shrink-0 px-5"><Link to="/tarjetas">{children}</Link></Button>;
