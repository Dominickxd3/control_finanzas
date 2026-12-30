/* ============================================================================
   FORMATO - moneda y fechas en espanol
============================================================================ */

const moneyFormat = new Intl.NumberFormat("es-PE", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/**
 * Las fechas de movimientos y metas son dias de calendario. La API las devuelve
 * como medianoche UTC, asi que se toma solo YYYY-MM-DD y se arma en hora local
 * para que no retrocedan un dia en zonas como America/Lima.
 */
export function parseDate(value: string | Date): Date {
  if (typeof value === "string") {
    const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
    if (match) return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  }
  return new Date(value);
}

/** Formatea un numero como moneda local: 1234.5 -> "S/ 1,234.50" */
export function formatMoney(value: number): string {
  return `S/ ${moneyFormat.format(value)}`;
}

/** 2026-08-16T... -> "16 ago. 2026" */
export function formatDate(value: string | Date | null): string {
  if (!value) return "Sin fecha";
  const date = parseDate(value);
  return date.toLocaleDateString("es-PE", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

/** Primera hora escrita en el texto, en 24 horas: "01:20 P. M." -> "13:20" */
export function leerHora(texto: string): string | undefined {
  const m = /(?<!\d)(\d{1,2}):(\d{2})(?::\d{2})?(?!\d)(?: ?([AP])\.? ?M\b)?/i.exec(texto);
  if (!m) return undefined;
  const h = m[3] && Number(m[1]) <= 12 ? (Number(m[1]) % 12) + (/p/i.test(m[3]) ? 12 : 0) : Number(m[1]);
  return h > 23 || Number(m[2]) > 59 ? undefined : `${String(h).padStart(2, "0")}:${m[2]}`;
}

/** "13:20" -> "1:20 p. m." */
export function formatHora(hora: string): string {
  const [h, m] = hora.split(":");
  return `${Number(h) % 12 || 12}:${m} ${Number(h) < 12 ? "a" : "p"}. m.`;
}

/** Fecha para <input type="date">: YYYY-MM-DD desde un objeto Date */
export function toDateInputValue(value: string | Date): string {
  const date = parseDate(value);
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, "0");
  const dd = String(date.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}
