import { useEffect, useRef, useState } from "react";
import { Loader2, Wrench } from "lucide-react";

import { Nombre, Simbolo } from "@/components/logo";
import { Button } from "@/components/ui/button";
import { comprobarServicio, useServicio } from "@/lib/servicio";

const CADA_MS = 10_000;

/** Cubre toda la app mientras el servidor no responde. Lo que estaba abierto sigue debajo, con lo escrito. */
export function Mantenimiento() {
  const estado = useServicio((s) => s.estado);
  return estado === "activo" ? null : <Pantalla sinRespuesta={estado === "sin-respuesta"} />;
}

function Pantalla({ sinRespuesta }: { sinRespuesta: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [revisando, setRevisando] = useState(false);

  useEffect(() => {
    ref.current?.showModal(); // queda encima de cualquier ventana abierta y bloquea lo de abajo
    const t = window.setInterval(() => void comprobarServicio(), CADA_MS);
    // Antes que nadie: con Escape tampoco se cierra el formulario que quedo debajo
    const sinEscape = (e: KeyboardEvent) => { if (e.key === "Escape") { e.preventDefault(); e.stopImmediatePropagation(); } };
    window.addEventListener("keydown", sinEscape, true);
    return () => { window.clearInterval(t); window.removeEventListener("keydown", sinEscape, true); };
  }, []);

  async function reintentar() {
    setRevisando(true);
    await Promise.all([comprobarServicio(), new Promise((r) => window.setTimeout(r, 600))]);
    setRevisando(false);
  }

  return (
    <dialog ref={ref} aria-labelledby="mantenimiento" onCancel={(e) => e.preventDefault()}
      className="pointer-events-auto m-0 h-dvh max-h-none w-full max-w-none overflow-y-auto bg-background text-foreground">
      <div className="flex min-h-full flex-col items-center justify-center px-6 py-10 text-center">
        <p className="flex items-center gap-2 text-lg"><Simbolo className="size-8" /><Nombre /></p>
        <span aria-hidden="true" className="mt-10 flex size-16 items-center justify-center rounded-2xl bg-accent"><Wrench className="size-7" /></span>
        <h1 id="mantenimiento" className="mt-6 text-[1.75rem] leading-tight font-bold tracking-[-0.02em] sm:text-[2.25rem]">Página en mantenimiento</h1>
        <p className="mt-3 max-w-md text-base text-muted-foreground">
          Volveremos en unos minutos. Sus datos están guardados y esta página se abrirá sola cuando terminemos.
        </p>
        {sinRespuesta && <p className="mt-3 max-w-md text-sm text-muted-foreground">Si otras páginas tampoco abren, revise su conexión a internet.</p>}
        <Button className="mt-8 h-11 px-6" disabled={revisando} onClick={() => void reintentar()}>
          {revisando && <Loader2 className="animate-spin" />} {revisando ? "Revisando…" : "Intentar ahora"}
        </Button>
      </div>
    </dialog>
  );
}
