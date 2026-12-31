import { useState } from "react";
import { ChevronDown, ExternalLink, Loader2, Send } from "lucide-react";
import { toast } from "sonner";

import { Estado } from "@/components/comun";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { apiRequest } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { confirmar } from "@/lib/confirmar";
import { mensajeError, useRefrescar, useTelegram } from "@/lib/data";

const PEDIDOS = [
  ["Anotar un gasto", "gasté 15 en almuerzo"],
  ["Anotar un ingreso", "recibí 200 de una venta"],
  ["Pagar una tarjeta", "pagué 200 de la Gold"],
  ["Ver un reporte", "reporte de este mes"],
  ["Reporte de una tarjeta, en PDF", "reporte de Yape en PDF"],
  ["Corregir lo último", "era 18"],
];

/** Conecta el Telegram de la persona con su cuenta para registrar y ver sus gastos desde el chat. */
export function TelegramCard() {
  const token = useAuth((s) => s.token);
  const { data, isError } = useTelegram();
  const refrescar = useRefrescar();
  const [enlace, setEnlace] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const conectado = !!data?.Conectado;

  async function pedir(accion: () => Promise<unknown>, defecto: string) {
    setOcupado(true);
    try {
      await accion();
    } catch (err) {
      toast.error(mensajeError(err, defecto));
    } finally {
      setOcupado(false);
    }
  }
  const conectar = () => pedir(async () => setEnlace((await apiRequest<{ Enlace: string }>("/telegram/enlace", { method: "POST", token })).Enlace), "No se pudo conectar");
  async function desconectar() {
    if (!(await confirmar("¿Desconectar Telegram?", "Ya no podrá registrar ni ver sus gastos desde el chat. Lo que registró se conserva.", "Desconectar"))) return;
    await pedir(async () => {
      await apiRequest("/telegram", { method: "DELETE", token });
      setEnlace(null);
      await refrescar("telegram");
      toast.success("Telegram desconectado");
    }, "No se pudo desconectar");
  }

  return (
    <Card role="region" aria-labelledby="telegram" className="entra gap-4 p-5">
      {/* Si no caben al lado del texto, los botones bajan y ocupan el ancho */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex min-w-0 flex-[999_1_17rem] items-center gap-3">
          <span aria-hidden="true" className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-accent"><Send className="size-5" /></span>
          <div className="min-w-0">
            <h2 id="telegram" className="text-base font-semibold">Telegram</h2>
            <p className="break-words text-muted-foreground">
              {isError ? "No se pudo consultar."
                : data && !data.Disponible ? "Falta conectar el bot de la app."
                : data?.Error ? data.Error
                : conectado ? "Conectado. Escríbale cuando quiera; también le avisa antes de que venza una tarjeta."
                : "Registre gastos y pida reportes escribiendo por chat."}
            </p>
          </div>
        </div>
        {data && !data.Disponible ? <Estado tono="neutro">Por configurar</Estado>
          : conectado ? (
            <div className="flex grow gap-2 *:flex-1">
              {data?.Bot && <Button asChild variant="outline" className="h-11 px-5"><a href={`https://t.me/${data.Bot}`} target="_blank" rel="noreferrer">Abrir chat</a></Button>}
              <Button variant="outline" className="h-11 px-5" disabled={ocupado} onClick={() => void desconectar()}>Desconectar</Button>
            </div>
          ) : data && !enlace && <Button className="h-11 grow px-5" disabled={ocupado || !!data.Error} onClick={() => void conectar()}>{ocupado && <Loader2 className="animate-spin" />} Conectar</Button>}
      </div>
      {enlace && !conectado && (
        <div className="flex flex-col gap-3 rounded-xl border border-border p-4 sm:flex-row sm:items-center sm:justify-between">
          <p>Abra el chat y pulse <strong className="font-semibold">Iniciar</strong>. Solo se hace una vez: después le escribe cuando quiera.</p>
          <Button asChild className="h-11 shrink-0 px-5"><a href={enlace} target="_blank" rel="noreferrer"><ExternalLink /> Abrir Telegram</a></Button>
        </div>
      )}
      {conectado && (
        <details className="group/pasos rounded-xl bg-muted">
          <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between rounded-xl px-4 font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
            Qué puede escribirle
            <ChevronDown className="size-4 transition-transform duration-200 group-open/pasos:rotate-180" aria-hidden="true" />
          </summary>
          <dl className="grid gap-x-8 px-4 pb-3 sm:grid-cols-2">
            {PEDIDOS.map(([que, ejemplo]) => <div key={que} className="py-2"><dt className="text-muted-foreground">{que}</dt><dd className="font-medium">«{ejemplo}»</dd></div>)}
          </dl>
        </details>
      )}
      {data && !data.Disponible && (
        <details className="group/pasos rounded-xl bg-muted">
          <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between rounded-xl px-4 font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
            Cómo conectarlo
            <ChevronDown className="size-4 transition-transform duration-200 group-open/pasos:rotate-180" aria-hidden="true" />
          </summary>
          <ol className="list-decimal space-y-2 pr-4 pb-4 pl-9 text-muted-foreground">
            <li>En Telegram, cree un bot con @BotFather. Le dará una llave: no la comparta.</li>
            <li>
              Agregue esta línea al archivo <code className="text-foreground">.env</code> del proyecto, con esa llave:
              <pre className="mt-2 overflow-x-auto rounded-lg border border-border bg-card p-3 text-xs text-foreground">TELEGRAM_BOT_TOKEN=</pre>
            </li>
            <li>Ejecute <code className="text-foreground">database/019_telegram.sql</code> y reinicie la app.</li>
          </ol>
        </details>
      )}
    </Card>
  );
}
