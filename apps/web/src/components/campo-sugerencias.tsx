import { useId, useState, type ComponentProps, type KeyboardEvent } from "react";
import { ChevronDown } from "lucide-react";
import { Input } from "@/components/ui/input";
import { normalizar } from "@/lib/bancos";
import { cn } from "@/lib/utils";

export type Opcion = { texto: string; /** Fondo CSS de la muestra */ muestra?: string; /** Imagen cuadrada, en lugar de la muestra */ icono?: string; /** Aclaracion a la derecha */ detalle?: string };
type Props<O extends Opcion> = Omit<ComponentProps<typeof Input>, "onChange" | "value"> & {
  value: string;
  opciones: O[];
  onEscribir: (texto: string) => void;
  onElegir?: (opcion: O) => void;
};

/** Campo para escoger de una lista que se filtra al escribir; acepta tambien un texto propio. */
export function CampoSugerencias<O extends Opcion>({ value, opciones, onEscribir, onElegir, className, ...props }: Props<O>) {
  const lista = useId();
  const [abierta, setAbierta] = useState(false);
  const [filtrar, setFiltrar] = useState(false);
  const [activa, setActiva] = useState(-1);
  const buscado = normalizar(value).split(/\s+/);
  const visibles = filtrar ? opciones.filter((o) => buscado.every((p) => normalizar(o.texto).includes(p))) : opciones;
  const mostrar = abierta && visibles.length > 0;

  function abrir() {
    setFiltrar(false); // al abrir se ven todas, aunque ya haya un texto
    setActiva(-1);
    setAbierta(true);
  }
  function elegir(o: O) {
    setAbierta(false);
    onEscribir(o.texto);
    onElegir?.(o);
  }
  function mover(i: number) {
    setActiva(i);
    document.getElementById(`${lista}-${i}`)?.scrollIntoView({ block: "nearest" });
  }
  function tecla(e: KeyboardEvent) {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!mostrar) return abrir();
      mover((activa + (e.key === "ArrowDown" ? 1 : activa < 0 ? 0 : -1) + visibles.length) % visibles.length);
    } else if (e.key === "Enter" && mostrar && activa >= 0) {
      e.preventDefault();
      elegir(visibles[activa]);
    } else if (e.key === "Escape" && mostrar) {
      e.stopPropagation();
      setAbierta(false);
    }
  }

  return (
    <div className="relative">
      <Input
        {...props}
        value={value}
        role="combobox"
        autoComplete="off"
        aria-expanded={mostrar}
        aria-controls={lista}
        aria-autocomplete="list"
        aria-activedescendant={mostrar && activa >= 0 ? `${lista}-${activa}` : undefined}
        className={cn("h-11", opciones.length > 0 && "pr-10", className)}
        onClick={abrir}
        onBlur={() => setAbierta(false)}
        onKeyDown={tecla}
        onChange={(e) => { onEscribir(e.target.value); setFiltrar(true); setActiva(-1); setAbierta(true); }}
      />
      {opciones.length > 0 && <ChevronDown className="pointer-events-none absolute top-3.5 right-3 size-4 text-muted-foreground" aria-hidden="true" />}
      {mostrar && (
        <ul id={lista} role="listbox" className="absolute inset-x-0 top-full z-50 mt-1 max-h-64 overflow-y-auto rounded-xl border border-border bg-popover p-1 text-popover-foreground shadow-[0_12px_32px_rgb(0_0_0/0.12)]">
          {visibles.map((o, i) => (
            <li
              key={`${o.texto}-${o.detalle}`}
              id={`${lista}-${i}`}
              role="option"
              aria-selected={i === activa}
              onPointerDown={(e) => e.preventDefault()} // el campo no pierde el foco antes de elegir
              onClick={() => elegir(o)}
              className={cn("flex min-h-11 cursor-pointer items-center gap-3 rounded-lg px-2.5 text-sm hover:bg-muted", i === activa && "bg-muted")}
            >
              {o.icono && <img src={o.icono} alt="" width={32} height={32} className="size-8 shrink-0 rounded-lg" />}
              {o.muestra && <span aria-hidden="true" className="h-5 w-8 shrink-0 rounded-[4px] ring-1 ring-black/10 ring-inset" style={{ background: o.muestra }} />}
              <span className="min-w-0 truncate">{o.texto}</span>
              {o.detalle && <span className="ml-auto shrink-0 text-xs text-muted-foreground">{o.detalle}</span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
