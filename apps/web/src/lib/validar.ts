import { toast } from "sonner";
import type { z } from "zod";

/** Valida con el mismo esquema Zod de la API y muestra el primer error. */
export function validar<T>(schema: z.ZodType<T>, valor: unknown): T | null {
  const r = schema.safeParse(valor);
  if (r.success) return r.data;
  toast.error(r.error.issues[0]?.message ?? "Revise los datos: hay uno que no es válido");
  return null;
}
