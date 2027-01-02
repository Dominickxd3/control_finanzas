import { useEffect, useRef, useState } from "react";
import { Loader2, Settings, Wrench } from "lucide-react";
import { motion, type Variants } from "motion/react";

import { Nombre, Simbolo } from "@/components/logo";
import { Button } from "@/components/ui/button";
import { comprobarServicio, useServicio } from "@/lib/servicio";

const CADA_MS = 10_000;
const SUBE: Variants = { oculto: { opacity: 0, y: 14 }, visible: { opacity: 1, y: 0, transition: { duration: 0.45, ease: "easeOut" } } };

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
      <motion.div initial="oculto" animate="visible" variants={{ visible: { transition: { staggerChildren: 0.09 } } }} className="flex min-h-full flex-col items-center justify-center px-6 py-10 text-center">
        <motion.p variants={SUBE} className="flex items-center gap-2 text-lg"><Simbolo className="size-8" /><Nombre /></motion.p>
        <motion.div variants={SUBE}><Taller /></motion.div>
        <motion.h1 variants={SUBE} id="mantenimiento" className="mt-8 text-[1.75rem] leading-tight font-bold tracking-[-0.02em] sm:text-[2.25rem]">Página en mantenimiento</motion.h1>
        <motion.p variants={SUBE} className="mt-3 max-w-md text-base text-muted-foreground">
          Volveremos en unos minutos. Sus datos están guardados y esta página se abrirá sola cuando terminemos.
        </motion.p>
        {sinRespuesta && <motion.p variants={SUBE} className="mt-3 max-w-md text-sm text-muted-foreground">Si otras páginas tampoco abren, revise su conexión a internet.</motion.p>}
        <motion.div variants={SUBE}><Button className="mt-8 h-11 px-6" disabled={revisando} onClick={() => void reintentar()}>
          {revisando && <Loader2 className="animate-spin" />} {revisando ? "Revisando…" : "Intentar ahora"}
        </Button></motion.div>
      </motion.div>
    </dialog>
  );
}

/** Un engranaje que gira y la llave que lo ajusta. Con «reducir movimiento» queda quieto. */
function Taller() {
  return (
    <span aria-hidden="true" className="relative mt-12 flex size-24 items-center justify-center">
      {[0, 1.3].map((delay) => (
        <motion.span key={delay} className="absolute inset-0 rounded-full border border-positivo motion-reduce:hidden" initial={{ opacity: 0, scale: 0.8 }}
          animate={{ opacity: [0, 0.45, 0], scale: [0.8, 1.15, 1.5] }} transition={{ duration: 2.6, delay, repeat: Infinity, ease: "easeOut" }} />
      ))}
      <span className="relative flex size-24 items-center justify-center rounded-full bg-accent">
        <motion.span animate={{ rotate: 360 }} transition={{ duration: 9, repeat: Infinity, ease: "linear" }}><Settings className="size-11" strokeWidth={1.6} /></motion.span>
      </span>
      <motion.span className="absolute -right-1 -bottom-1 flex size-10 items-center justify-center rounded-full bg-primary text-primary-foreground ring-4 ring-background"
        animate={{ rotate: [0, -28, 12, 0] }} transition={{ duration: 1.8, repeat: Infinity, repeatDelay: 0.7, ease: "easeInOut" }}><Wrench className="size-5" /></motion.span>
    </span>
  );
}
