/* ============================================================================
   FORMATO - moneda y fechas en espanol
============================================================================ */

const moneyFormat = new Intl.NumberFormat("es-PE", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** Formatea un numero como soles peruanos: 1234.5 -> "S/ 1,234.50" */
export function formatMoney(value: number): string {
  return `S/ ${moneyFormat.format(value)}`;
}

/** 2026-08-16T... -> "16 ago. 2026" */
export function formatDate(value: string | Date | null): string {
  if (!value) return "Sin fecha";
  const date = new Date(value);
  return date.toLocaleDateString("es-PE", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

/** Fecha para <input type="date">: YYYY-MM-DD desde un objeto Date */
export function toDateInputValue(value: string | Date): string {
  const date = new Date(value);
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, "0");
  const dd = String(date.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}