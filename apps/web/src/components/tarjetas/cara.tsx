import { useId } from "react";
import { motion } from "motion/react";
import { DibujoTarjeta } from "@/components/tarjetas/dibujo";
import { aliasSinBanco, disenoTarjeta } from "@/lib/bancos";
import { billeteraDe } from "@/lib/billeteras";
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

export function fondoTarjeta(t: Tarjeta) {
  const { fondo: [inicio, fin], dibujo } = disenoTarjeta(t.Banco, t.Alias, t.Tipo);
  return `linear-gradient(115deg, ${inicio} ${dibujo === "ondas" ? 10 : 35}%, ${fin})`;
}

/** Logo de la billetera sobre dos circulos suaves, para que el fondo no sea un color plano. */
function LogoBilletera({ nombre, oscura }: { nombre: string; oscura: boolean }) {
  const logo = billeteraDe(nombre)?.logo;
  return (
    <>
      <svg viewBox="0 0 320 202" fill="#fff" className="absolute inset-0 size-full" aria-hidden="true">
        <circle cx="236" cy="122" r="138" opacity={oscura ? 0.14 : 0.06} />
        <circle cx="236" cy="122" r="88" opacity={oscura ? 0.18 : 0.08} />
      </svg>
      {logo && <img src={logo} alt="" className="absolute top-14 right-[7%] h-[calc(91%-3.5rem)] w-[40%] object-contain" />}
    </>
  );
}

/** La misma tarjeta del Wallet, reducida entera: 56 px de ancho, 80 en pantallas grandes. Decorativa. */
export function MiniTarjeta({ t, className }: { t: Tarjeta; className?: string }) {
  const billetera = t.Tipo === "B" ? billeteraDe(t.Banco) : undefined;
  return (
    <span aria-hidden="true" className={cn("relative block aspect-[1.586] w-[calc(288px*var(--s))] shrink-0 overflow-hidden rounded-md shadow-sm ring-1 ring-foreground/10 [--s:0.19444] 2xl:[--s:0.27778]", className)} style={{ background: fondoTarjeta(t) }}>
      {billetera
        ? <img src={billetera.logo} alt="" className="absolute inset-0 m-auto h-[82%] w-[82%] object-contain" />
        : <span className="absolute top-0 left-0 block aspect-[1.586] w-72 origin-top-left scale-(--s)"><CaraTarjeta t={t} /></span>}
    </span>
  );
}

/** Como se vera en el Wallet mientras se llena el formulario. Sin banco, el lugar que ocupara. */
export function VistaTarjeta({ t }: { t: Tarjeta }) {
  const caja = "relative aspect-[1.586] w-full max-w-72 overflow-hidden rounded-2xl";
  if (!t.Banco.trim()) return <div className={cn(caja, "flex items-center justify-center border border-dashed border-border bg-muted/40 px-6 text-center text-sm text-muted-foreground")}>Escoja su banco y aquí verá su tarjeta</div>;
  const fondo = fondoTarjeta(t);
  const escritos = (t.Ultimos4 ?? "").padEnd(4, "•");
  return (
    <div role="img" aria-label={`Así se verá: ${t.Banco} ${t.Alias}${t.Ultimos4 ? `, •• ${t.Ultimos4}` : ""}`} className={cn(caja, "shadow-lg ring-1 ring-foreground/10")}>
      {/* Solo cambia con suavidad al cambiar de diseño, no con cada tecla */}
      <motion.div key={fondo} aria-hidden="true" initial={{ opacity: 0, scale: 0.98 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.2 }} className="absolute inset-0" style={{ background: fondo }}>
        <CaraTarjeta t={{ ...t, Ultimos4: escritos }} />
      </motion.div>
    </div>
  );
}

/** Contenido de la tarjeta: ordenado como se ve en el telefono, sin chip ni numero completo. */
export function CaraTarjeta({ t }: { t: Tarjeta }) {
  const id = useId().replace(/[^\w-]/g, "");
  const diseno = disenoTarjeta(t.Banco, t.Alias, t.Tipo);
  const alias = aliasSinBanco(t.Banco, t.Alias);
  const oscura = diseno.tinta === "oscura";
  const izquierda = diseno.tinta === "izquierda" && "text-[#1b2470]";
  const billetera = t.Tipo === "B";
  const icono = billetera && billeteraDe(t.Banco)?.icono;
  const [primera, ...resto] = alias.split(" ");
  const bcp = /^bcp$/i.test(t.Banco.trim());
  const flecha = <span aria-hidden="true" className={cn("text-[0.7em] not-italic", diseno.tinta === "izquierda" && "text-[#f0562b]")}>❯</span>;
  return (
    <span className={cn("absolute inset-0 flex flex-col justify-between px-4 pt-3 pb-4", oscura ? "text-[#0b2a5b]" : "text-white", diseno.dibujo === "ondas" && "[text-shadow:0_1px_2px_rgb(0_0_0/0.3)]")}>
      <DibujoTarjeta diseno={diseno} id={id} />
      {billetera && <LogoBilletera nombre={t.Banco} oscura={oscura} />}
      <span className="relative flex h-7 items-center justify-between gap-3">
        <span className={cn("flex min-w-0 items-center gap-0.5 truncate font-extrabold tracking-tight", bcp ? "text-2xl italic" : "text-lg", izquierda)}>
          {bcp ? <>{flecha}{t.Banco}{flecha}</> : <>{icono && <img src={icono} alt="" className="mr-2 size-8 shrink-0 rounded-lg" />}<span className="truncate">{t.Banco}</span></>}
        </span>
        {billetera && alias.toLowerCase() === t.Banco.toLowerCase() ? null : /^io$/i.test(alias) ? (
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
      {!billetera && <SinContacto className="relative mt-1 self-end" />}
      <span className="relative flex h-10 items-end justify-between gap-2 whitespace-nowrap">
        <span className={cn("text-base tracking-wider tabular-nums", izquierda)}>{billetera ? <span className="text-sm tracking-normal">Billetera</span> : <>•••• {t.Ultimos4}</>}</span>
        <span className="flex flex-col items-end gap-0.5">
          {t.Marca && <Marca marca={t.Marca} recuadro={["ondas", "franja", "confeti"].includes(diseno.dibujo)} oscura={oscura} />}
          {t.Tipo === "D" && <span className="text-[10px] leading-3 font-medium">Débito</span>}
        </span>
      </span>
    </span>
  );
}
