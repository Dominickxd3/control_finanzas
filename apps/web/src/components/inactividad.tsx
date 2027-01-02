import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { apiRequest } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { AVISO_MS, cerrarPorInactividad, marcarUso, restante, USO_VIDEO } from "@/lib/inactividad";

const USO = ["pointerdown", "pointermove", "keydown", "wheel", "touchmove", USO_VIDEO] as const;
const RADIO = 34;

/** Cuenta el tiempo sin uso: avisa un minuto antes y luego cierra la sesion. */
export function Inactividad() {
  const token = useAuth((s) => s.token);
  const [quedan, setQuedan] = useState<number | null>(null); // segundos; null: aun no hay que avisar
  const senal = useRef(0);

  /** El servidor tambien cuenta: se le dice que la persona sigue aqui aunque no consulte nada */
  const usar = useCallback(() => {
    marcarUso();
    setQuedan(null);
    if (Date.now() - senal.current < 60_000) return;
    senal.current = Date.now();
    void apiRequest("/auth/actividad", { token }).catch(() => undefined);
  }, [token]);

  const cerrar = useCallback(() => {
    cerrarPorInactividad();
    useAuth.getState().olvidar();
  }, []);

  useEffect(() => {
    if (!token) return;
    senal.current = Date.now();
    let ultimo = 0;
    /** Falso si la sesion termino */
    const revisar = () => {
      if (!localStorage.getItem("cf_token")) { useAuth.getState().olvidar(); return false; } // se cerro en otra pestaña
      const falta = restante();
      if (falta <= 0) { cerrar(); return false; }
      setQuedan(falta <= AVISO_MS ? Math.ceil(falta / 1000) : null);
      return falta > AVISO_MS;
    };
    // Primero se revisa: al volver al celular, el primer toque no revive una sesion vencida. Con el aviso abierto, decide su boton.
    const alUsar = () => {
      if (Date.now() - ultimo < 1000) return;
      ultimo = Date.now();
      if (revisar()) usar();
    };
    const alVolver = () => { if (document.visibilityState === "visible") revisar(); };
    const reloj = window.setInterval(revisar, 1000);
    for (const e of USO) window.addEventListener(e, alUsar, { capture: true, passive: true });
    document.addEventListener("visibilitychange", alVolver);
    window.addEventListener("pageshow", alVolver);
    window.addEventListener("storage", alVolver);
    revisar();
    return () => {
      window.clearInterval(reloj);
      for (const e of USO) window.removeEventListener(e, alUsar, { capture: true });
      document.removeEventListener("visibilitychange", alVolver);
      window.removeEventListener("pageshow", alVolver);
      window.removeEventListener("storage", alVolver);
    };
  }, [token, usar, cerrar]);

  return (
    <Dialog open={quedan !== null} onOpenChange={(a) => !a && usar()}>
      <DialogContent role="alertdialog" showCloseButton={false} className="gap-0 rounded-2xl p-6 text-center sm:max-w-sm">
        <span aria-hidden="true" className="relative mx-auto grid size-20 place-items-center">
          <svg viewBox="0 0 76 76" className="absolute inset-0 -rotate-90" fill="none" strokeWidth="5">
            <circle cx="38" cy="38" r={RADIO} className="stroke-foreground/10" />
            <circle cx="38" cy="38" r={RADIO} strokeLinecap="round" pathLength={60} strokeDasharray={`${quedan ?? 0} 60`} className="stroke-primary transition-[stroke-dasharray] duration-1000 ease-linear motion-reduce:transition-none" />
          </svg>
          <span className="text-2xl font-semibold tracking-tight tabular-nums">{quedan}</span>
        </span>
        <DialogTitle className="mt-4 text-lg font-semibold">¿Sigue ahí?</DialogTitle>
        <DialogDescription className="mt-1 text-sm">Por seguridad, su sesión se cerrará en menos de un minuto. Lo que estaba escribiendo se conserva.</DialogDescription>
        <div className="mt-6 flex flex-col gap-2">
          <Button className="h-12" onClick={usar}>Seguir conectado</Button>
          <Button variant="ghost" className="h-11" onClick={cerrar}>Cerrar sesión</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
