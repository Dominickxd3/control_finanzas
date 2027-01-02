/* Moneda y fechas: viven en @cf/shared porque la API las usa en los correos. */
export { formatDate, formatHora, formatMoney, parseDate, toDateInputValue } from "@cf/shared";

const MENORES = new Set(["de", "del", "la", "las", "el", "los", "y", "en"]);
/** "MALL AVENTURA SAN JUAN LIMA PE" -> "Mall Aventura San Juan". Solo cambia lo que el banco manda en mayusculas; las siglas y codigos quedan igual. */
export function nombreComercio(texto: string): string {
  if (!/[A-Z]/.test(texto) || texto !== texto.toUpperCase()) return texto;
  const corto = texto.replace(/\s+(LIMA\s+)?PE$/, "").trim() || texto;
  return corto.split(/\s+/).map((p, i) => {
    if (/\d/.test(p) || !/[AEIOUÁÉÍÓÚ]/.test(p)) return p;
    const bajo = p.toLowerCase();
    return i && MENORES.has(bajo) ? bajo : bajo.replace(/\p{L}/u, (l) => l.toUpperCase());
  }).join(" ");
}
