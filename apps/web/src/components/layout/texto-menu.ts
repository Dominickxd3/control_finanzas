import { cn } from "@/lib/utils";

/** Todo lo que cambia al contraer se mueve al mismo ritmo que el ancho del menu */
export const RITMO = "duration-300 ease-menu motion-reduce:transition-none";
/** Texto que se desvanece; oculto deja de leerse y de recibir el foco */
export const texto = (contraido: boolean) => cn("overflow-hidden whitespace-nowrap transition-[opacity,visibility]", RITMO, contraido && "invisible opacity-0");
