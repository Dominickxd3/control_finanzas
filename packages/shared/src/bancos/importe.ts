/** Importe exacto en céntimos: no usar floats para reconciliar. Admite notación PE y europea. */
export function importeCentimos(texto: string, entero = false): number | null {
  let s = texto.trim().toUpperCase().replace(/^(?:S\/\.?|US\$|USD|PEN)\s*/, "");
  let negativo = false;
  if (/^\(.*\)$/.test(s)) { negativo = true; s = s.slice(1, -1).trim(); }
  if (/^-/.test(s) || /(?:-|\s*CR)$/.test(s)) {
    if (negativo || (/^-/.test(s) && /(?:-|\s*CR)$/.test(s))) return null;
    negativo = true;
    s = s.replace(/^-\s*|(?:-|\s*CR)$/g, "").trim();
  }
  s = s.replace(/^\+\s*/, "");
  if (/^(?:\d{1,3}(?:\.\d{3})+|\d+),\d{2}$/.test(s)) s = s.replace(/\./g, "").replace(",", ".");
  else if (/^(?:\d{1,3}(?:,\d{3})+|\d*)\.\d{2}$/.test(s)) s = s.replace(/,/g, "");
  else if (entero && /^(?:\d{1,3}(?:,\d{3})+|\d+)$/.test(s)) s = s.replace(/,/g, "") + ".00";
  else return null;
  const [u, d] = s.split(".");
  const n = Number(u || "0") * 100 + Number(d);
  return Number.isSafeInteger(n) ? (negativo ? -n : n) : null;
}
