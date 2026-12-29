import { useCallback, useEffect, useRef, useState } from "react";
import type { UbicacionInput } from "@cf/shared";
import { Loader2, MapPin } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { apiRequest } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { usePerfil, useRefrescar } from "@/lib/data";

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
  const falta = !!usePerfil().data?.pedirUbicacion;
  const [abierto, setAbierto] = useState(false);
  const [buscando, setBuscando] = useState(false);
  const enviado = useRef<string | null>(null);

  const enviar = useCallback(async (u: UbicacionInput | { Motivo: Motivo }) => {
    enviado.current = token;
    setAbierto(false);
    await apiRequest("/auth/ubicacion", { method: "POST", token, body: u }).catch(() => undefined); // no debe estorbar
    await refrescar("perfil");
  }, [token, refrescar]);

  const permitir = useCallback(async () => {
    setBuscando(true);
    const u = await punto();
    setBuscando(false);
    await enviar(u);
  }, [enviar]);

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

  return (
    <Dialog open={abierto} onOpenChange={(a) => !a && !buscando && void enviar({ Motivo: "NO_ACEPTO" })}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <span className="mb-1 flex size-11 items-center justify-center rounded-xl bg-primary text-primary-foreground" aria-hidden="true"><MapPin className="size-5" /></span>
          <DialogTitle>¿Desde dónde ingresa?</DialogTitle>
          <DialogDescription>
            Por seguridad se registra desde dónde se entra a cada cuenta. Solo lo ve el administrador y se toma una vez por ingreso. Elija «Permitir» en el aviso del navegador.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter className="flex-row gap-2">
          <Button variant="outline" className="h-12 flex-1" disabled={buscando} onClick={() => void enviar({ Motivo: "NO_ACEPTO" })}>Ahora no</Button>
          <Button className="h-12 flex-1" disabled={buscando} onClick={() => void permitir()}>{buscando && <Loader2 className="animate-spin" />} {buscando ? "Buscando…" : "Compartir"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
