import {
  Banknote, BusFront, Clapperboard, Gift, GraduationCap, HeartPulse, House, Landmark, Laptop, Lightbulb, Tag, TrendingUp, Utensils, Wallet,
  type LucideIcon,
} from "lucide-react";
import type { Categoria } from "./types";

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
  otros: Wallet,
  "otros ingresos": Wallet,
  "otros gastos": Wallet,
};
const clave = (s?: string | null) => (s ?? "").normalize("NFD").replace(/\p{M}/gu, "").trim().toLowerCase();

export function iconoCategoria(c?: Pick<Categoria, "Icono" | "Nombre">): LucideIcon {
  return ICONOS[clave(c?.Icono)] ?? ICONOS[clave(c?.Nombre)] ?? Tag;
}
