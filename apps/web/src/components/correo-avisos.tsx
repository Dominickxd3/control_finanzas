import { useState } from "react";
import { Loader2, MailCheck } from "lucide-react";
import { toast } from "sonner";

import { Estado } from "@/components/comun";
import { Card } from "@/components/ui/card";
import { apiRequest } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { mensajeError, useCorreoAvisos, useRefrescar } from "@/lib/data";
import { soporte } from "@/lib/soporte-activo";
import type { CorreoAvisos } from "@/lib/types";

/** Interruptor de los avisos por correo. Al activarlo, la API manda un correo de prueba. */
export function CorreoAvisosCard() {
  const token = useAuth((s) => s.token);
  const { data, isError } = useCorreoAvisos();
  const refrescar = useRefrescar();
  const [guardando, setGuardando] = useState(false);
  const activo = !!data?.Activo;
  const porConfigurar = !!data && !data.Disponible;

  async function cambiar() {
    setGuardando(true);
    try {
      const r = await apiRequest<CorreoAvisos>("/correo-avisos", { method: "PUT", body: { Activo: !activo }, token });
      await refrescar("correo-avisos");
      toast.success(r.Activo ? `Activado. Le enviamos un correo a ${r.Correo}` : "Ya no recibirá avisos por correo");
    } catch (err) {
      toast.error(mensajeError(err, "No se pudo cambiar"));
    } finally {
      setGuardando(false);
    }
  }

  return (
    <Card className="entra gap-4 p-5">
      <div className="flex items-center justify-between gap-3">
      <div className="flex min-w-0 items-center gap-3">
        <span aria-hidden="true" className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-accent"><MailCheck className="size-5" /></span>
        <div className="min-w-0">
          <h2 id="correo-avisos" className="text-base font-semibold">Avisos por correo</h2>
          <p className="break-words text-muted-foreground">
            {isError ? "No disponible por ahora. Intente más tarde."
              : porConfigurar ? "No disponible por ahora."
              : activo ? `Se envían a ${data?.Correo}.`
              : "Reciba sus notificaciones aunque la app esté cerrada."}
          </p>
        </div>
      </div>
      {porConfigurar && !activo ? <Estado tono="neutro">No disponible</Estado> : soporte ? data && <Estado tono="neutro">{activo ? "Activado" : "Apagado"}</Estado> : <button
        type="button"
        role="switch"
        aria-checked={activo}
        aria-labelledby="correo-avisos"
        disabled={!data || guardando}
        onClick={() => void cambiar()}
        className="group flex h-11 w-14 shrink-0 items-center justify-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
      >
        <span className="flex h-7 w-12 items-center rounded-full bg-zinc-400 p-0.5 transition-colors duration-200 group-aria-checked:bg-primary dark:bg-zinc-600">
          <span className="flex size-6 items-center justify-center rounded-full bg-white text-black shadow-sm transition-transform duration-200 group-aria-checked:translate-x-5 dark:group-aria-checked:bg-zinc-900 dark:group-aria-checked:text-white">
            {guardando && <Loader2 className="size-4 animate-spin" />}
          </span>
        </span>
      </button>}
      </div>
    </Card>
  );
}
