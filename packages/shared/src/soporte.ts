/* Lo que un administrador puede registrar o cambiar dentro de la cuenta de otra persona. Lo demas (clave, conexiones, permisos) no. */
const CAMBIOS = {
  transacciones: "MOVIMIENTO", tarjetas: "TARJETAS", "estados-tarjeta": "TARJETAS", "buzon/pagos": "TARJETAS", boletas: "BOLETAS", "metas-ahorro": "METAS", "plan-mensual": "PLAN", categorias: "CATEGORIA",
} as const;
export type CambioSoporte = (typeof CAMBIOS)[keyof typeof CAMBIOS];

/** Que cambia esa ruta de la API (sin /api); null si no le esta permitida. */
export function queCambia(ruta: string): CambioSoporte | null {
  const limpia = ruta.split("?")[0];
  for (const [parte, que] of Object.entries(CAMBIOS)) if (limpia === `/${parte}` || limpia.startsWith(`/${parte}/`)) return que;
  return null;
}
