import { useEffect, useRef, useState, type FormEvent } from "react";
import { CirclePlay, ExternalLink, Loader2, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { idYoutube, videoSchema } from "@cf/shared";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { apiRequest } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { confirmar } from "@/lib/confirmar";
import { mensajeError, useRefrescar, useVideos } from "@/lib/data";
import { formatDate } from "@/lib/format";
import { USO_VIDEO } from "@/lib/inactividad";
import { useRecorridoPendiente } from "@/lib/recorrido";
import type { Persona, VideoAyuda } from "@/lib/types";
import { validar } from "@/lib/validar";
import { useVideoPendiente } from "@/lib/videos";

const YOUTUBE = "https://www.youtube-nocookie.com";
/** Los ultimos segundos suelen ser la despedida */
const SUFICIENTE = 0.9;
/** Si en este tiempo el reproductor no responde, no se deja a nadie fuera de su cuenta */
const SIN_RESPUESTA_MS = 12_000;

type Avance = { parte: number; /** YouTube no responde o no deja verlo */ fallo: boolean };

/** Reproductor de YouTube. Solo cuenta lo que de verdad se reproduce: adelantar no suma. */
function Reproductor({ video, alAvanzar }: { video: VideoAyuda; alAvanzar?: (a: Avance) => void }) {
  const marco = useRef<HTMLIFrameElement>(null);
  const avisar = useRef(alAvanzar);
  avisar.current = alAvanzar;
  useEffect(() => {
    let visto = 0;
    let antes: number | null = null;
    let dura = 0;
    let responde = false;
    const saludar = () => marco.current?.contentWindow?.postMessage(JSON.stringify({ event: "listening", id: video.Id, channel: "widget" }), YOUTUBE);
    const saludo = window.setInterval(() => { if (!responde) saludar(); }, 500); // hasta que conteste
    const espera = window.setTimeout(() => { if (!responde) avisar.current?.({ parte: 0, fallo: true }); }, SIN_RESPUESTA_MS);
    const alRecibir = (e: MessageEvent) => {
      if (e.origin !== YOUTUBE || e.source !== marco.current?.contentWindow || typeof e.data !== "string") return;
      let m: { event?: string; info?: { currentTime?: number; duration?: number } | number | null };
      try { m = JSON.parse(e.data); } catch { return; }
      responde = true;
      if (m.event === "onError") return avisar.current?.({ parte: 0, fallo: true });
      const info = typeof m.info === "object" ? m.info : null;
      if (info?.duration) dura = info.duration;
      const ahora = info?.currentTime;
      if (ahora === undefined) return;
      const paso = antes === null ? 0 : ahora - antes;
      antes = ahora;
      if (paso <= 0 || paso > 3) return; // pausa, o salto hacia adelante o atras
      visto += paso;
      window.dispatchEvent(new Event(USO_VIDEO)); // ver el video es usar la app: no se cierra la sesion
      if (dura) avisar.current?.({ parte: Math.min(1, visto / dura / SUFICIENTE), fallo: false });
    };
    window.addEventListener("message", alRecibir);
    return () => { window.clearInterval(saludo); window.clearTimeout(espera); window.removeEventListener("message", alRecibir); };
  }, [video.Id]);
  return (
    <div className="aspect-video w-full overflow-hidden rounded-xl bg-black">
      <iframe ref={marco} title={video.Titulo} className="size-full" allow="autoplay; encrypted-media; fullscreen; picture-in-picture" allowFullScreen referrerPolicy="strict-origin-when-cross-origin"
        src={`${YOUTUBE}/embed/${video.Youtube}?enablejsapi=1&rel=0&playsinline=1&hl=es&origin=${encodeURIComponent(window.location.origin)}`} />
    </div>
  );
}

const EnYoutube = ({ video }: { video: VideoAyuda }) => (
  <Button asChild variant="outline" className="h-12 flex-1"><a href={`https://www.youtube.com/watch?v=${video.Youtube}`} target="_blank" rel="noreferrer"><ExternalLink /> Abrir en YouTube</a></Button>
);

/** Al entrar, el video que aun no vio. Se continua al terminarlo. */
export function VideoObligatorio() {
  const video = useVideoPendiente();
  const recorrido = useRecorridoPendiente();
  if (!video || recorrido) return null;
  return <Ver key={video.Id} video={video} />;
}

function Ver({ video }: { video: VideoAyuda }) {
  const { token, logout } = useAuth();
  const refrescar = useRefrescar();
  const [{ parte, fallo }, setAvance] = useState<Avance>({ parte: 0, fallo: false });
  const [guardando, setGuardando] = useState(false);
  const listo = parte >= 1 || fallo;

  async function continuar() {
    setGuardando(true);
    try {
      await apiRequest(`/videos/${video.Id}/visto`, { method: "POST", token });
      await refrescar("videos");
    } catch (err) {
      toast.error(mensajeError(err, "No se pudo continuar"));
    } finally {
      setGuardando(false);
    }
  }
  return (
    <Dialog open>
      <DialogContent showCloseButton={false} onEscapeKeyDown={(e) => e.preventDefault()} className="max-h-seguro gap-5 overflow-y-auto p-5 sm:max-w-2xl sm:p-6">
        <DialogHeader>
          <DialogTitle className="text-lg break-words">{video.Titulo}</DialogTitle>
          <DialogDescription>{fallo ? "El video no se pudo mostrar aquí. Puede abrirlo en YouTube y continuar." : listo ? "Listo. Puede volver a verlo en Mi perfil, Preferencias." : "Véalo completo para continuar."}</DialogDescription>
        </DialogHeader>
        <Reproductor video={video} alAvanzar={(a) => setAvance((v) => (v.parte >= 1 ? v : a))} />
        {!fallo && <Progress value={parte * 100} aria-label="Visto del video" className="h-2" />}
        <div className="flex flex-col-reverse gap-2 sm:flex-row">
          {fallo ? <EnYoutube video={video} /> : <Button variant="ghost" className="h-12 flex-1" onClick={logout}>Cerrar sesión</Button>}
          <Button className="h-12 flex-1" disabled={!listo || guardando} onClick={() => void continuar()}>{guardando && <Loader2 className="animate-spin" />} Continuar</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** En Preferencias: los videos publicados, para verlos otra vez. */
export function VideosAyuda() {
  const { data } = useVideos();
  const [ver, setVer] = useState<VideoAyuda | null>(null);
  return (
    <>
      {data?.Videos?.map((v) => (
        <div key={v.Id} className="flex min-h-14 items-center justify-between gap-4 py-2">
          <span className="min-w-0 break-words">{v.Titulo}</span>
          <Button variant="outline" className="h-11 shrink-0 px-5" aria-label={`Ver video: ${v.Titulo}`} onClick={() => setVer(v)}><CirclePlay /> Ver</Button>
        </div>
      ))}
      <Dialog open={!!ver} onOpenChange={(a) => !a && setVer(null)}>
        <DialogContent className="max-h-seguro overflow-y-auto p-5 sm:max-w-2xl sm:p-6">
          <DialogHeader className="pr-10"><DialogTitle className="text-lg break-words">{ver?.Titulo}</DialogTitle><DialogDescription className="sr-only">Video de ayuda</DialogDescription></DialogHeader>
          {ver && <Reproductor video={ver} />}
        </DialogContent>
      </Dialog>
    </>
  );
}

/** Para el administrador: publica un video y ve quien falta. */
export function PublicarVideo({ personas }: { personas: Persona[] }) {
  const token = useAuth((s) => s.token);
  const refrescar = useRefrescar();
  const { data, error } = useVideos();
  const [abierto, setAbierto] = useState(false);
  const [titulo, setTitulo] = useState("");
  const [enlace, setEnlace] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const activas = personas.filter((u) => u.Estado === "A");
  const malo = !!enlace.trim() && !idYoutube(enlace);

  async function hacer(accion: () => Promise<unknown>, bien: string, defecto: string) {
    setOcupado(true);
    try {
      await accion();
      await refrescar("videos");
      toast.success(bien);
      return true;
    } catch (err) {
      toast.error(mensajeError(err, defecto));
      return false;
    } finally {
      setOcupado(false);
    }
  }
  async function publicar(e: FormEvent) {
    e.preventDefault();
    const datos = { Titulo: titulo, Enlace: enlace };
    if (!validar(videoSchema, datos)) return;
    if (await hacer(() => apiRequest("/videos", { method: "POST", body: datos, token }), "Video publicado. Les aparecerá al entrar.", "No se pudo publicar")) { setTitulo(""); setEnlace(""); }
  }
  async function quitar(v: VideoAyuda) {
    if (await confirmar("¿Quitar el video?", `«${v.Titulo}» dejará de aparecerles. En YouTube no cambia.`)) await hacer(() => apiRequest(`/videos/${v.Id}`, { method: "DELETE", token }), "Video quitado", "No se pudo quitar");
  }

  return (
    <>
      <Button variant="outline" className="h-11 px-5" onClick={() => setAbierto(true)}><CirclePlay /> Video de ayuda</Button>
      <Dialog open={abierto} onOpenChange={setAbierto}>
        <DialogContent className="max-h-seguro gap-5 overflow-y-auto sm:max-w-lg">
          <DialogHeader className="pr-10">
            <DialogTitle>Video de ayuda</DialogTitle>
            <DialogDescription>Cada persona recibe una notificación y debe verlo para continuar.</DialogDescription>
          </DialogHeader>
          {error || data?.Disponible === false ? <p className="text-sm text-muted-foreground">{error ? mensajeError(error, "No se pudo consultar") : "Aún no disponible: falta preparar la base de datos."}</p> : (
            <form onSubmit={publicar} className="flex flex-col gap-4">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="video-enlace">Enlace de YouTube</Label>
                <Input id="video-enlace" type="url" inputMode="url" required placeholder="https://youtu.be/…" className="h-12" value={enlace} aria-invalid={malo} aria-describedby="video-nota" onChange={(e) => setEnlace(e.target.value)} />
                <p id="video-nota" className={`text-xs ${malo ? "text-destructive" : "text-muted-foreground"}`}>{malo ? "No es un enlace de un video de YouTube." : "El video puede ser público u oculto, no privado."}</p>
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="video-titulo">Título</Label>
                <Input id="video-titulo" required minLength={3} maxLength={80} placeholder="Cómo registrar sus gastos" className="h-12" value={titulo} onChange={(e) => setTitulo(e.target.value)} />
              </div>
              <Button type="submit" className="h-12" disabled={ocupado || malo}>{ocupado && <Loader2 className="animate-spin" />} Publicar</Button>
            </form>
          )}
          {!!data?.Videos?.length && (
            <ul aria-label="Videos publicados" className="divide-y divide-border border-t border-border">
              {data.Videos.toReversed().map((v) => {
                const faltan = activas.filter((u) => !v.VistoPor?.includes(u.Id));
                return (
                  <li key={v.Id} className="flex items-center gap-3 py-3">
                    <div className="min-w-0 flex-1">
                      <p className="font-medium break-words">{v.Titulo}</p>
                      <p className="text-sm break-words text-muted-foreground">{formatDate(v.Fecha)} · {faltan.length ? `Falta: ${faltan.slice(0, 3).map((u) => u.Nombre.split(" ")[0]).join(", ")}${faltan.length > 3 ? ` y ${faltan.length - 3} más` : ""}` : "Ya lo vieron todos"}</p>
                    </div>
                    <Button variant="outline" size="icon" className="size-11 shrink-0" disabled={ocupado} aria-label={`Quitar ${v.Titulo}`} onClick={() => void quitar(v)}><Trash2 /></Button>
                  </li>
                );
              })}
            </ul>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
