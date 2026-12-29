import { createElement } from "react";
import { iconoCategoria } from "@/lib/categorias";
import type { Categoria } from "@/lib/types";
import { cn } from "@/lib/utils";

/** Icono de la categoria con su color. El trazo se mezcla con el del texto para que se lea en claro y oscuro. */
export function IconoCategoria({ categoria, className }: { categoria?: Categoria; className?: string }) {
  const color = categoria?.Color ?? "#6B7280";
  return (
    <span
      aria-hidden="true"
      data-slot="icono-categoria"
      className={cn("flex size-9 shrink-0 items-center justify-center rounded-lg [&>svg]:size-[18px]", className)}
      style={{
        backgroundColor: `color-mix(in srgb, ${color} 16%, transparent)`,
        color: `color-mix(in srgb, ${color} 55%, var(--foreground))`,
      }}
    >
      {createElement(iconoCategoria(categoria))}
    </span>
  );
}
