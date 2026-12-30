import { createElement, type ReactNode } from "react";
import { iconoCategoria, type Dibujo } from "@/lib/categorias";
import type { Categoria } from "@/lib/types";
import { cn } from "@/lib/utils";

/* Dibujos propios: una mano que entrega un billete a otra y una tienda con su carrito */
const DIBUJOS: Record<Dibujo, ReactNode> = {
  yapeo: (
    <>
      <path d="M12.5 2.5H3a1 1 0 0 0-1 1v6.5a1 1 0 0 0 1 1h11a1 1 0 0 0 1-1V9" />
      <circle cx="7.5" cy="6.75" r="1.5" />
      <path d="M22 2h-4.6L13 5.6a1.4 1.4 0 0 0 1.8 2.2L17 6.2M22 9.5h-3.2" />
      <path d="m2 21 2.6-3.2a4 4 0 0 1 3.1-1.5h4.8a1.4 1.4 0 0 1 0 2.9H9.5" />
      <path d="m13.8 18.6 4.8-4a1.4 1.4 0 0 1 1.9 2.1l-4.6 4.4a3 3 0 0 1-2.1.9H7" />
    </>
  ),
  minimarket: (
    <>
      <path d="M7 1.5h1.6l1.2 4.6h6.4l1-3.4H9M10.8 8.1h.01M15.2 8.1h.01" />
      <path d="M4.6 10.2h14.8l2.1 3.6h-19zM2.5 13.8a2.4 2.4 0 0 0 4.75 0 2.4 2.4 0 0 0 4.75 0 2.4 2.4 0 0 0 4.75 0 2.4 2.4 0 0 0 4.75 0" />
      <path d="M4.5 16.2v6.3h15v-6.3M8 22.5v-3.3h3.5v3.3" />
    </>
  ),
};

/** Icono de la categoria con su color. El trazo se mezcla con el del texto para que se lea en claro y oscuro. */
export function IconoCategoria({ categoria, dibujo, className }: { categoria?: Categoria; /** Ver dibujoDe */ dibujo?: Dibujo; className?: string }) {
  const color = categoria?.Color ?? "#6B7280";
  return (
    <span
      aria-hidden="true"
      data-slot="icono-categoria"
      className={cn("flex size-9 shrink-0 items-center justify-center rounded-lg [&>svg]:size-[18px]", dibujo && "[&>svg]:size-6", className)}
      style={{
        backgroundColor: `color-mix(in srgb, ${color} 16%, transparent)`,
        color: `color-mix(in srgb, ${color} 55%, var(--foreground))`,
      }}
    >
      {dibujo ? (
        <svg data-slot={`icono-${dibujo}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round">{DIBUJOS[dibujo]}</svg>
      ) : createElement(iconoCategoria(categoria))}
    </span>
  );
}
