/* Piezas del inicio de sesion y del registro. */
import { useState, type ComponentProps, type FormEvent, type ReactNode } from "react";
import { motion } from "motion/react";
import { CircleAlert, CircleCheck, Eye, EyeOff, Loader2 } from "lucide-react";
import { Link } from "react-router";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type AccesoProps = {
  titulo: string;
  intro: string;
  error: string | null;
  aviso?: string | null;
  /** Otra forma de ingresar, debajo del boton */
  otra?: ReactNode;
  cargando: boolean;
  boton: string;
  botonCargando: string;
  onSubmit: (e: FormEvent) => void;
  pie: { pregunta: string; enlace: string; a: string };
  children: ReactNode;
};

export function Acceso({ titulo, intro, error, aviso, otra, cargando, boton, botonCargando, onSubmit, pie, children }: AccesoProps) {
  return (
    <motion.div className="w-full max-w-[400px]" initial="oculto" animate="visible" variants={{ visible: { transition: { staggerChildren: 0.06 } } }}>
      <motion.div variants={SUBE}>
        <p className="mb-3 text-xs font-semibold tracking-[0.1em] text-muted-foreground uppercase">Finanzas personales</p>
        <h1 className="text-[2rem] leading-[1.1] font-bold tracking-[-0.03em] lg:text-[2.5rem]">{titulo}</h1>
        <p className="mt-2.5 text-base text-muted-foreground">{intro}</p>
      </motion.div>

      {aviso && !error && (
        <p role="status" className="mt-6 flex items-start gap-2 rounded-xl bg-positivo/12 px-3.5 py-3 text-sm text-positivo">
          <CircleCheck className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          {aviso}
        </p>
      )}
      {error && (
        <motion.p key={error} role="alert" animate={{ x: [0, -6, 6, -3, 0] }} transition={{ duration: 0.3 }}
          className="mt-6 flex items-start gap-2 rounded-xl bg-destructive/10 px-3.5 py-3 text-sm text-destructive">
          <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          {error}
        </motion.p>
      )}

      <form onSubmit={onSubmit} className="mt-7 flex flex-col gap-5">
        <motion.div variants={SUBE} className="flex flex-col gap-5">{children}</motion.div>
        <motion.div variants={SUBE}>
          <Button type="submit" disabled={cargando} className="mt-1 h-12 w-full text-base">
            {cargando && <Loader2 className="animate-spin" />}
            {cargando ? botonCargando : boton}
          </Button>
        </motion.div>
      </form>

      <motion.div variants={SUBE}>
        {otra && (
          <>
            <p className="my-4 flex items-center gap-3 text-xs text-muted-foreground before:h-px before:flex-1 before:bg-border after:h-px after:flex-1 after:bg-border">o</p>
            {otra}
          </>
        )}
        <p className="mt-6 mb-2 text-center text-sm text-muted-foreground">{pie.pregunta}</p>
        <Button asChild variant="secondary" className="h-12 w-full text-base text-foreground"><Link to={pie.a}>{pie.enlace}</Link></Button>
      </motion.div>
    </motion.div>
  );
}

const SUBE = { oculto: { opacity: 0, y: 10 }, visible: { opacity: 1, y: 0, transition: { duration: 0.25 } } };

type CampoProps = ComponentProps<"input"> & { id: string; etiqueta: string };

export function Campo({ etiqueta, ...props }: CampoProps) {
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={props.id} className="font-semibold">{etiqueta}</Label>
      <Input {...props} className="h-12 border-zinc-400 px-4 md:text-base dark:border-zinc-600" />
    </div>
  );
}

export function CampoClave({ etiqueta, ...props }: CampoProps) {
  const [visible, setVisible] = useState(false);
  const accion = visible ? "Ocultar contraseña" : "Ver contraseña";
  const Icono = visible ? EyeOff : Eye;
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={props.id} className="font-semibold">{etiqueta}</Label>
      <div className="relative">
        <Input
          {...props}
          type={visible ? "text" : "password"}
          autoCapitalize="none"
          spellCheck={false}
          className="h-12 border-zinc-400 pr-14 pl-4 md:text-base dark:border-zinc-600"
        />
        <Button type="button" variant="ghost" size="icon" title={accion} aria-label={accion}
          className="absolute top-0.5 right-0.5 size-11 text-muted-foreground" onClick={() => setVisible((v) => !v)}>
          <Icono />
        </Button>
      </div>
    </div>
  );
}
