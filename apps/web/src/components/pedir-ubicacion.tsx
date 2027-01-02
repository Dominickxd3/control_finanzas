import { useCallback, useEffect, useRef, useState } from "react";
import type { UbicacionInput } from "@cf/shared";
import { Clock, Loader2, MapPin, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { apiRequest } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { toast } from "sonner";
import { usePerfil, useRefrescar } from "@/lib/data";
import { useRecorridoPendiente } from "@/lib/recorrido";
import { useVideoPendiente } from "@/lib/videos";

type Motivo = Extract<UbicacionInput, { Motivo: string }>["Motivo"];

const punto = () =>
  new Promise<UbicacionInput>((ok) =>
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => ok({ Latitud: coords.latitude, Longitud: coords.longitude, PrecisionM: coords.accuracy }),
      (e) => ok({ Motivo: e.code === e.PERMISSION_DENIED ? "BLOQUEADA" : "NO_DISPONIBLE" }),
      { enableHighAccuracy: true, timeout: 12_000, maximumAge: 60_000 },
    ),
  );

/** Una vez por ingreso: explica para que es y recien entonces el navegador pregunta. No impide usar la aplicacion. */
export function PedirUbicacion() {
  const token = useAuth((s) => s.token);
  const refrescar = useRefrescar();
  const recorrido = useRecorridoPendiente();
  const video = useVideoPendiente();
  const falta = !!usePerfil().data?.pedirUbicacion && !recorrido && video === null;
  const [abierto, setAbierto] = useState(false);
  const [buscando, setBuscando] = useState(false);
  const enviado = useRef<string | null>(null);

  const enviar = useCallback(async (u: UbicacionInput | { Motivo: Motivo }) => {
    enviado.current = token;
    setAbierto(false);
    setBuscando(false);
    await apiRequest("/auth/ubicacion", { method: "POST", token, body: u }).then(
      () => { if ("Latitud" in u) toast.success("Ubicación registrada"); },
      () => undefined, // no debe estorbar
    );
    await refrescar("perfil");
  }, [token, refrescar]);

  const permitir = useCallback(async () => {
    setBuscando(true);
    const u = await punto();
    if (enviado.current === token) return; // eligio «Ahora no» mientras se buscaba
    await enviar(u);
  }, [enviar, token]);

  useEffect(() => {
    if (!falta || enviado.current === token) return;
    // Sin https (salvo localhost) el navegador no da la ubicacion
    if (!window.isSecureContext || !navigator.geolocation) return void enviar({ Motivo: "NO_DISPONIBLE" });
    let activo = true;
    void navigator.permissions.query({ name: "geolocation" }).then((p) => p.state, () => "prompt").then((estado) => {
      if (!activo) return;
      if (estado === "granted") void permitir();
      else if (estado === "denied") void enviar({ Motivo: "BLOQUEADA" });
      else setAbierto(true);
    });
    return () => { activo = false; };
    // Solo al cambiar la sesion o al saber que falta
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [falta, token]);

  const omitir = () => void enviar({ Motivo: "NO_ACEPTO" });

  return (
    <Dialog open={abierto} onOpenChange={(a) => !a && omitir()}>
      <DialogContent className="gap-0 overflow-hidden p-0 sm:max-w-[400px]">
        <Mapa buscando={buscando} />
        <div className="p-6">
          <DialogHeader>
            <DialogTitle className="text-xl tracking-[-0.01em]">¿Desde dónde ingresa?</DialogTitle>
            <DialogDescription className="leading-relaxed" aria-live="polite">
              {buscando
                ? "Si el navegador lo pregunta, elija «Permitir». Puede tardar unos segundos."
                : "Comparta su ubicación para ayudar a detectar ingresos que no sean suyos."}
            </DialogDescription>
          </DialogHeader>
          <ul className="mt-5 flex flex-col gap-3 text-sm">
            <li className="flex items-center gap-3"><ShieldCheck className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />Solo la ve el administrador</li>
            <li className="flex items-center gap-3"><Clock className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />Se toma una vez por ingreso</li>
          </ul>
          <DialogFooter className="mt-6 flex-row gap-2">
            <Button variant="outline" className="h-12 flex-1" onClick={omitir}>Ahora no</Button>
            <Button className="h-12 flex-1" disabled={buscando} onClick={() => void permitir()}>
              {buscando && <Loader2 className="animate-spin" />} {buscando ? "Buscando…" : "Compartir"}
            </Button>
          </DialogFooter>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** Plano ilustrativo, no un mapa real. El pulso solo aparece mientras se busca. */
function Mapa({ buscando }: { buscando: boolean }) {
  return (
    <div className="relative h-40 overflow-hidden border-b bg-muted" aria-hidden="true">
      <svg viewBox="0 0 400 160" preserveAspectRatio="xMidYMid slice" className="size-full" fill="none">
        <path d="M262 98 L348 84 L362 160 L272 160 Z" className="fill-positivo/20" />
        <path d="M-10 34 C70 22 110 62 176 52 S320 6 410 22" className="stroke-foreground/10" strokeWidth="16" />
        <g className="stroke-card" strokeWidth="7">
          <path d="M-10 128 L410 66" />
          <path d="M64 -10 L96 170" />
          <path d="M238 -10 L270 170" />
          <path d="M330 -10 L364 170" />
        </g>
        <path d="M150 -10 L186 170" className="stroke-card" strokeWidth="14" />
        <path d="M-10 84 L410 22" className="stroke-card" strokeWidth="4" />
      </svg>
      <span className="absolute top-1/2 left-1/2 flex size-14 -translate-1/2 items-center justify-center">
        {buscando && <span className="absolute inset-0 rounded-full bg-primary/25 motion-safe:animate-ping" />}
        <span className="relative flex size-14 items-center justify-center rounded-full bg-primary text-primary-foreground ring-6 ring-card"><MapPin className="size-6" /></span>
      </span>
    </div>
  );
}
