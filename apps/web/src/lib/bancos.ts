import { CATALOGO, type Diseno, type Producto } from "./tarjetas-catalogo";

/* Aspecto de cada tarjeta segun el alias (Gold, Platinum, Black...) y el banco.
   Todos los fondos admiten texto blanco. Sin logos. */
const BANCOS: [RegExp, string][] = [
  [/bbva|continental/, "#004481"],
  [/bcp|banco de credito/, "#002a8d"],
  [/interbank/, "#00703a"],
  [/scotia/, "#c8102e"],
  [/banbif/, "#00699a"],
  [/pichincha/, "#0f265c"],
  [/falabella/, "#3f6b1f"],
  [/ripley/, "#5b2a86"],
  [/nacion/, "#a3121b"],
  [/mibanco/, "#00664f"],
  [/diners/, "#3b4a5a"],
  [/\bsip\b/, "#0072a8"],
];
const OTROS = ["#27272a", "#0b4a43", "#4c1d36", "#1f3a5f", "#5c3a12"];

/** Nivel escrito en el alias: [patron, color inicial, color final] */
const NIVELES: [RegExp, string, string][] = [
  [/\b(gold|oro|dorada)\b/, "#6f5828", "#8f733a"],
  [/\b(platinum|platino|silver|plata)\b/, "#4b5058", "#6b717a"],
  [/\b(black|negra|signature|infinite)\b/, "#0c0c0e", "#36363b"],
];

export const normalizar = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();

/** Colores [inicio, fin] del fondo. El nivel del alias manda sobre el banco. */
export function fondoTarjeta(banco: string, alias: string): [string, string] {
  const nivel = NIVELES.find(([patron]) => patron.test(normalizar(alias)));
  if (nivel) return [nivel[1], nivel[2]];
  const color = colorBanco(banco);
  return [color, `color-mix(in srgb, ${color} 78%, black)`];
}

const IGUALES: Record<string, string> = { gold: "oro", dorada: "oro", platino: "platinum", classic: "clasica" };
const palabras = (s: string) => normalizar(s).replace(/american express/g, "amex").split(/[^a-z0-9]+/).filter(Boolean).map((p) => IGUALES[p] ?? p);

/** Banco del catalogo segun lo escrito. */
export const bancoDe = (banco: string) => CATALOGO.find((b) => b.patron.test(normalizar(banco)));

/**
 * Tarjeta del catalogo cuyas palabras estan todas en el alias; si calzan varias, la mas precisa.
 * Si el banco tiene una sola de debito, es esa aunque el alias diga otra cosa.
 */
export function productoDe(banco: string, alias: string, tipo: "C" | "D" = "C"): Producto | undefined {
  const escritas = palabras(`${banco} ${alias}`);
  const suyos = bancoDe(banco)?.productos.filter((p) => (p.tipo ?? "C") === tipo) ?? [];
  return suyos
    .map((p) => ({ p, claves: p.claves ?? palabras(p.nombre) }))
    .filter(({ claves }) => claves.every((c) => escritas.includes(c)))
    .sort((a, b) => b.claves.length - a.claves.length)[0]?.p ?? (tipo === "D" && suyos.length === 1 ? suyos[0] : undefined);
}

export function disenoTarjeta(banco: string, alias: string, tipo: "C" | "D" = "C"): Diseno {
  return productoDe(banco, alias, tipo)?.diseno ?? { fondo: fondoTarjeta(banco, alias), dibujo: "ondas" };
}

/** "BCP LATAM PASS GOLD" -> "LATAM PASS GOLD": el banco ya se lee a la izquierda. */
export function aliasSinBanco(banco: string, alias: string): string {
  const b = banco.trim();
  const resto = alias.trim().slice(b.length);
  return b && normalizar(alias).startsWith(normalizar(b) + " ") ? resto.trim() : alias;
}

export function colorBanco(banco: string): string {
  const nombre = normalizar(banco);
  const conocido = BANCOS.find(([patron]) => patron.test(nombre));
  if (conocido) return conocido[1];
  // Banco no listado: siempre el mismo color para el mismo nombre
  const suma = [...nombre].reduce((acc, c) => acc + c.charCodeAt(0), 0);
  return OTROS[suma % OTROS.length];
}

/** "Interbank •• 0937" */
export const nombreTarjeta = (t: { Banco: string; Ultimos4: string }) => `${t.Banco} •• ${t.Ultimos4}`;
