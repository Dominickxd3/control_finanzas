import { useId } from "react";
import { DibujoTarjeta } from "@/components/tarjetas/dibujo";
import { aliasSinBanco, disenoTarjeta } from "@/lib/bancos";
import type { Tarjeta } from "@/lib/types";
import { cn } from "@/lib/utils";

/** Marca escrita en texto, no el logo oficial. */
function Marca({ marca, recuadro, oscura }: { marca: NonNullable<Tarjeta["Marca"]>; recuadro: boolean; oscura: boolean }) {
  if (marca === "AMEX") return <span className="flex size-10 items-center justify-center bg-[#0a6fc2] text-center text-[7px] leading-tight font-extrabold whitespace-normal text-white">AMERICAN EXPRESS</span>;
  if (marca === "MASTERCARD") return <span className={cn("text-sm font-bold tracking-tight", oscura && "text-zinc-900")}>mastercard</span>;
  return <span className={cn("text-2xl leading-none font-extrabold tracking-tight italic", recuadro ? "bg-white px-3 py-2 text-[#1a1f71]" : oscura && "text-[#1a1f71]")}>VISA</span>;
}

function SinContacto({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 28" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" className={cn("h-6 w-5", className)} aria-hidden="true">
      <path d="M3 10.5Q5 14 3 17.5M8 8Q11.5 14 8 20M13 5.5Q18 14 13 22.5M18 3Q24.5 14 18 25" />
    </svg>
  );
}

/** Contenido de la tarjeta: ordenado como se ve en el telefono, sin chip ni numero completo. */
export function CaraTarjeta({ t }: { t: Tarjeta }) {
  const id = useId().replace(/[^\w-]/g, "");
  const diseno = disenoTarjeta(t.Banco, t.Alias, t.Tipo);
  const alias = aliasSinBanco(t.Banco, t.Alias);
  const oscura = diseno.tinta === "oscura";
  const izquierda = diseno.tinta === "izquierda" && "text-[#1b2470]";
  const [primera, ...resto] = alias.split(" ");
  const bcp = /^bcp$/i.test(t.Banco.trim());
  const flecha = <span aria-hidden="true" className={cn("text-[0.7em] not-italic", diseno.tinta === "izquierda" && "text-[#f0562b]")}>❯</span>;
  return (
    <span className={cn("absolute inset-0 flex flex-col justify-between px-4 pt-3 pb-4", oscura ? "text-[#0b2a5b]" : "text-white", diseno.dibujo === "ondas" && "[text-shadow:0_1px_2px_rgb(0_0_0/0.3)]")}>
      <DibujoTarjeta diseno={diseno} id={id} />
      <span className="relative flex h-7 items-center justify-between gap-3">
        <span className={cn("flex min-w-0 items-center gap-0.5 truncate font-extrabold tracking-tight", bcp ? "text-2xl italic" : "text-lg", izquierda)}>
          {bcp ? <>{flecha}{t.Banco}{flecha}</> : <span className="truncate">{t.Banco}</span>}
        </span>
        {/^io$/i.test(alias) ? (
          <span className="shrink-0 text-3xl leading-none font-extrabold tracking-tighter">i<span className="bg-linear-to-r from-[#8f9cf0] to-[#a5e3e8] bg-clip-text pr-0.5 text-transparent">O</span></span>
        ) : /^latam$/i.test(primera) && resto.length > 0 ? (
          <span className="flex max-w-[55%] shrink-0 flex-col text-xs leading-3.5 tracking-wider uppercase">
            <span className="text-sm leading-3.5 font-extrabold">{primera}</span>{" "}
            <span className="truncate">{resto.join(" ")}</span>
          </span>
        ) : (
          <span className="max-w-[60%] shrink-0 truncate text-xs font-semibold tracking-wide uppercase">{alias}</span>
        )}
      </span>
      <SinContacto className="relative mt-1 self-end" />
      <span className="relative flex h-10 items-end justify-between gap-2 whitespace-nowrap">
        <span className={cn("text-base tracking-wider tabular-nums", izquierda)}>•••• {t.Ultimos4}</span>
        <span className="flex flex-col items-end gap-0.5">
          {t.Marca && <Marca marca={t.Marca} recuadro={["ondas", "franja", "confeti"].includes(diseno.dibujo)} oscura={oscura} />}
          {t.Tipo === "D" && <span className="text-[10px] leading-3 font-medium">Débito</span>}
        </span>
      </span>
    </span>
  );
}
