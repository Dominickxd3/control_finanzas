import {
  ArrowRightLeft, Banknote, BusFront, Clapperboard, CreditCard, Gift, GraduationCap, HeartPulse, House, Landmark, Laptop, Lightbulb, PiggyBank, Tag, TrendingUp, Utensils, Wallet,
  type LucideIcon,
} from "lucide-react";
import type { Categoria, Tarjeta, Transaccion } from "./types";

/* Claves de dbo.Categorias.Icono (database/schema.sql) y, si falta, el nombre de la categoria. */
const ICONOS: Record<string, LucideIcon> = {
  sueldo: Banknote,
  gratificacion: Gift,
  cts: Landmark,
  freelance: Laptop,
  inversiones: TrendingUp,
  comida: Utensils,
  alimentacion: Utensils,
  transporte: BusFront,
  casa: House,
  vivienda: House,
  servicios: Lightbulb,
  ocio: Clapperboard,
  salud: HeartPulse,
  educacion: GraduationCap,
  ahorro: PiggyBank,
  "a su nombre": ArrowRightLeft,
  "tarjeta de credito": CreditCard,
  otros: Wallet,
  "otros ingresos": Wallet,
  "otros gastos": Wallet,
};
const clave = (s?: string | null) => (s ?? "").normalize("NFD").replace(/\p{M}/gu, "").trim().toLowerCase();

/** Aun no se dijo en que se gasto */
export const sinClasificar = (c?: Pick<Categoria, "Nombre">) => clave(c?.Nombre) === "otros gastos";

export type Dibujo = "yapeo" | "minimarket";
/** Dibujo propio del movimiento, en lugar del icono de su categoria. En un yapeo a otra persona (o Plin), solo mientras no se clasifique. */
export function dibujoDe(t: Pick<Transaccion, "Monto" | "TarjetaId" | "categoria" | "Descripcion">, tarjetas: Pick<Tarjeta, "Id" | "Tipo">[] = []): Dibujo | undefined {
  if (t.categoria?.Tipo === "G" && /\bMINI ?MARKET/i.test(t.Descripcion ?? "")) return "minimarket";
  return t.Monto > 0 && sinClasificar(t.categoria) && tarjetas.some((x) => x.Id === t.TarjetaId && x.Tipo === "B") ? "yapeo" : undefined;
}

export function iconoCategoria(c?: Pick<Categoria, "Icono" | "Nombre">): LucideIcon {
  return ICONOS[clave(c?.Icono)] ?? ICONOS[clave(c?.Nombre)] ?? Tag;
}
