import { Banknote, ChevronRight, CirclePlay, CreditCard, Gauge, PiggyBank, SlidersHorizontal, Trophy, UserPlus, type LucideIcon } from "lucide-react";
import { Link } from "react-router";
import type { Aviso } from "@/lib/plan";
import { cn } from "@/lib/utils";

const ICONOS: Record<Aviso["tipo"], LucideIcon> = {
  gasto: Gauge, pago: CreditCard, ingreso: Banknote, plan: SlidersHorizontal, meta: PiggyBank, logro: Trophy, acceso: UserPlus, video: CirclePlay,
};
const TONOS: Record<Aviso["tono"], string> = {
  mal: "bg-destructive/10 text-destructive",
  alerta: "bg-amber-100 text-amber-800 dark:bg-amber-400/15 dark:text-amber-300",
  bien: "bg-positivo/12 text-positivo",
  neutro: "bg-muted text-foreground",
};

/** Un aviso: lleva a la pantalla donde se atiende. Lo usan el panel de la campana y la pagina. */
export function FilaAviso({ aviso: a, leida, onAbrir }: { aviso: Aviso; leida?: boolean; onAbrir?: () => void }) {
  const Icono = ICONOS[a.tipo];
  return (
    <Link to={a.a} onClick={onAbrir}
      className="flex items-center gap-3 p-4 outline-none transition-colors hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset">
      <span className={cn("flex size-10 shrink-0 items-center justify-center rounded-lg", TONOS[a.tono])}>
        <Icono className="size-5" aria-hidden="true" />
      </span>
      <span className="min-w-0 flex-1">
        <span className={cn("block text-sm", leida ? "font-medium" : "font-semibold")}>{a.titulo}</span>
        <span className="block text-sm break-words whitespace-pre-line text-muted-foreground">{a.detalle.replaceAll("S/ ", "S/\u00a0")}</span>
      </span>
      {!leida && <span className="size-2 shrink-0 rounded-full bg-[#b91c1c]" aria-hidden="true" />}
      <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
    </Link>
  );
}
