import { useState } from "react";
import { ExternalLink, Loader2, MessageCircle } from "lucide-react";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Estado } from "@/components/comun";
import { apiRequest } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { confirmar } from "@/lib/confirmar";
import { mensajeError, useRefrescar, useWhatsapp } from "@/lib/data";

export function WhatsappCard() {
  const token = useAuth(s => s.token);
  const { data, isError } = useWhatsapp();
  const refrescar = useRefrescar();
  const [telefono, setTelefono] = useState("");
  const [enlace, setEnlace] = useState("");
  const [ocupado, setOcupado] = useState(false);
  async function pedir(accion: () => Promise<void>) {
    setOcupado(true);
    try { await accion(); }
    catch (err) { toast.error(mensajeError(err, "No se pudo completar la conexión.")); }
    finally { setOcupado(false); }
  }
  const conectar = () => pedir(async () => {
    const r = await apiRequest<{ Enlace: string }>("/whatsapp/enlace", { method: "POST", token, body: { telefono } });
    setEnlace(r.Enlace);
  });
  async function desconectar() {
    if (!(await confirmar("¿Desconectar WhatsApp?", "Se conserva su información financiera. El chat dejará de tener acceso.", "Desconectar"))) return;
    await pedir(async () => {
      await apiRequest("/whatsapp", { method: "DELETE", token });
      setEnlace("");
      await refrescar("whatsapp");
      toast.success("WhatsApp desconectado");
    });
  }
  return (
    <Card role="region" aria-labelledby="whatsapp" className="entra gap-4 p-5">
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex min-w-0 flex-[999_1_17rem] items-center gap-3">
          <span aria-hidden="true" className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"><MessageCircle className="size-5" /></span>
          <div className="min-w-0">
            <h2 id="whatsapp" className="text-base font-semibold">WhatsApp</h2>
            <p className="text-muted-foreground">{isError ? "No se pudo consultar." : data?.Error ?? (data?.Conectado ? "Su conversación es privada y está vinculada a su cuenta." : "Registre movimientos y consulte reportes desde el chat.")}</p>
          </div>
        </div>
        {data?.Conectado ? <Estado tono="neutro">{data.Disponible ? "Conectado" : "En pausa"}</Estado>
          : data && !data.Disponible ? <Estado tono="neutro">Por configurar</Estado> : null}
      </div>
      {data?.Conectado ? (
        <div className="flex flex-wrap gap-2 *:grow">
          {data.Disponible && data.Bot && <Button asChild variant="outline"><a href={`https://wa.me/${data.Bot}`} target="_blank" rel="noreferrer">Abrir chat <ExternalLink /></a></Button>}
          <Button variant="outline" disabled={ocupado} onClick={() => void desconectar()}>Desconectar</Button>
        </div>
      ) : data?.Disponible && !data.Error && (
        <form className="flex flex-col gap-3" onSubmit={e => { e.preventDefault(); void conectar(); }}>
          <label htmlFor="whatsapp-numero" className="text-sm font-medium">Su número de WhatsApp (con código de país)</label>
          <Input id="whatsapp-numero" type="tel" autoComplete="tel" placeholder="+519XXXXXXXX" required value={telefono} onChange={e => { setTelefono(e.target.value); setEnlace(""); }} />
          <Button type="submit" disabled={ocupado || !/^\+?[1-9]\d{7,14}$/.test(telefono.trim())}>{ocupado && <Loader2 className="animate-spin" />}{enlace ? "Generar otro enlace" : "Conectar WhatsApp"}</Button>
          {enlace && <div className="flex flex-col gap-3 rounded-xl border border-border p-4">
            <p className="text-sm">Abra WhatsApp desde el número indicado y envíe el mensaje de vinculación sin cambiarlo. Vence en 5 minutos.</p>
            <Button asChild variant="outline"><a href={enlace} target="_blank" rel="noreferrer"><ExternalLink /> Abrir WhatsApp y vincular</a></Button>
          </div>}
        </form>
      )}
      {data?.Disponible && <p className="text-xs text-muted-foreground">Las respuestas se envían cuando usted escribe. Los recordatorios automáticos están desactivados en WhatsApp.</p>}
    </Card>
  );
}
