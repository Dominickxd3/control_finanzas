import { ArrowLeft, UserRoundCog } from "lucide-react";

import { Button } from "@/components/ui/button";
import { useAuth } from "@/lib/auth";
import { soporte } from "@/lib/soporte-activo";

/** Siempre a la vista en modo soporte: de quien es la cuenta y como volver. */
export function AvisoSoporte() {
  const salir = useAuth((s) => s.logout);
  if (!soporte) return null;
  return (
    <div role="status" aria-label="Modo soporte" className="flex min-h-12 items-center gap-3 bg-amber-100 py-1 pt-[max(0.25rem,env(safe-area-inset-top))] pr-[max(0.5rem,env(safe-area-inset-right))] pl-[max(1rem,env(safe-area-inset-left))] text-sm text-amber-950 dark:bg-amber-950 dark:text-amber-100">
      <UserRoundCog className="size-4 shrink-0" aria-hidden="true" />
      <p className="min-w-0 flex-1 leading-tight">
        <span className="block truncate"><span className="max-sm:hidden">Está en la cuenta</span><span className="sm:hidden">Cuenta</span> de <strong className="font-semibold">{soporte.user.nombre}</strong></span>
        <span className="block text-xs">Puede registrar, editar y eliminar</span>
      </p>
      <Button className="h-11 shrink-0 px-4" onClick={salir}><ArrowLeft /> Volver<span className="max-sm:sr-only"> al administrador</span></Button>
    </div>
  );
}
