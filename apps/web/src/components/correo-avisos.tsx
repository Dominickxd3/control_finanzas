import { useState } from "react";
import { ChevronDown, Loader2, MailCheck } from "lucide-react";
import { toast } from "sonner";

import { Estado } from "@/components/comun";
import { Card } from "@/components/ui/card";
import { apiRequest } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { mensajeError, useCorreoAvisos, useRefrescar } from "@/lib/data";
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
            {isError ? "No disponible. Ejecute database/006_avisos_correo.sql."
              : porConfigurar ? "Falta conectar la cuenta que enviará los correos."
              : activo ? `Se envían a ${data?.Correo}.`
              : "Reciba sus notificaciones aunque la app esté cerrada."}
          </p>
        </div>
      </div>
      {porConfigurar && !activo ? <Estado tono="neutro">Por configurar</Estado> : <button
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
      {porConfigurar && (
        <details className="group/pasos rounded-xl bg-muted">
          <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between rounded-xl px-4 font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
            Cómo activarlos
            <ChevronDown className="size-4 transition-transform duration-200 group-open/pasos:rotate-180" aria-hidden="true" />
          </summary>
          <ol className="list-decimal space-y-2 pr-4 pb-4 pl-9 text-muted-foreground">
            <li>En su cuenta de Google, active la verificación en dos pasos y cree una contraseña de aplicación.</li>
            <li>
              Agregue estas líneas al archivo <code className="text-foreground">.env</code> del proyecto, con su correo y esa contraseña:
              <pre className="mt-2 overflow-x-auto rounded-lg border border-border bg-card p-3 text-xs text-foreground">{"SMTP_HOST=smtp.gmail.com\nSMTP_PORT=587\nSMTP_USER=\nSMTP_PASSWORD="}</pre>
            </li>
            <li>Reinicie la app con <code className="text-foreground">iniciar-local.bat</code>. Aquí aparecerá el interruptor.</li>
          </ol>
        </details>
      )}
    </Card>
  );
}
