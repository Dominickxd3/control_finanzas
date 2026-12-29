import { billeteraDe } from "./billeteras";
import { CATALOGO, type Diseno, type Producto } from "./tarjetas-catalogo";

/* Aspecto de cada tarjeta segun el alias (Gold, Platinum, Black...) y el banco.
   Todos los fondos admiten texto blanco. Sin logos, salvo las billeteras (ver billeteras.ts). */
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

type Tipo = "C" | "D" | "B";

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
export function productoDe(banco: string, alias: string, tipo: Tipo = "C"): Producto | undefined {
  const escritas = palabras(`${banco} ${alias}`);
  const suyos = bancoDe(banco)?.productos.filter((p) => (p.tipo ?? "C") === tipo) ?? [];
  return suyos
    .map((p) => ({ p, claves: p.claves ?? palabras(p.nombre) }))
    .filter(({ claves }) => claves.every((c) => escritas.includes(c)))
    .sort((a, b) => b.claves.length - a.claves.length)[0]?.p ?? (tipo === "D" && suyos.length === 1 ? suyos[0] : undefined);
}

export function disenoTarjeta(banco: string, alias: string, tipo: Tipo = "C"): Diseno {
  if (tipo === "B") return billeteraDe(banco)?.diseno ?? { fondo: fondoTarjeta(banco, ""), dibujo: "liso" };
  return productoDe(banco, alias, tipo)?.diseno ?? { fondo: fondoTarjeta(banco, alias), dibujo: "ondas" };
}

/** El color que identifica a la tarjeta. Las blancas (plumas) usan el azul de su dibujo. */
export function colorTarjeta(t: { Banco: string; Alias: string; Tipo: Tipo }): string {
  const { fondo: [inicio], dibujo } = disenoTarjeta(t.Banco, t.Alias, t.Tipo);
  return dibujo === "plumas" ? "#235a8c" : inicio;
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

/** "Interbank •• 0937"; una billetera, "Yape" o "Yape · PERSONAL" */
export const nombreTarjeta = (t: { Banco: string; Alias: string; Ultimos4?: string | null }) =>
  t.Ultimos4 ? `${t.Banco} •• ${t.Ultimos4}` : normalizar(t.Alias) === normalizar(t.Banco) ? t.Banco : `${t.Banco} · ${t.Alias}`;

export const TIPOS: Record<Tipo, string> = { C: "Crédito", D: "Débito", B: "Billetera" };

type DeArchivo = { Id: number; Banco: string; Tipo: Tipo; Ultimos4?: string | null; NumerosAnteriores?: string[] };
/** Si esos 4 digitos son de la tarjeta, ahora o antes de renovarla */
export const esSuNumero = (t: { Ultimos4?: string | null; NumerosAnteriores?: string[] }, digitos: string) => t.Ultimos4 === digitos || !!t.NumerosAnteriores?.includes(digitos);

/**
 * Tarjeta a la que pertenece un estado de cuenta, sin importar cual se eligio. Los digitos la identifican
 * (segura); una cuenta de ahorros no los trae, asi que se propone la unica de debito de ese banco.
 * null: no se sabe o no esta en el Wallet.
 */
export function tarjetaDelArchivo<T extends DeArchivo>(textos: string[], tarjetas: T[], elegida: T): { tarjeta: T; segura: boolean } | null {
  const lineas = textos.map(normalizar);
  const unica = (lista: T[], segura: boolean) => {
    const tarjeta = lista.find((t) => t.Id === elegida.Id) ?? (lista.length === 1 ? lista[0] : undefined);
    return tarjeta ? { tarjeta, segura } : null;
  };
  const ahorros = lineas.find((t) => /^estado de cuenta (de )?ahorros?\b/.test(t));
  if (ahorros) return unica(tarjetas.filter((t) => t.Tipo === "D" && bancoDe(t.Banco)?.patron.test(ahorros)), false);
  // Fuera de los movimientos: uno puede nombrar otra tarjeta ("PAGO TARJETA ****1234")
  const digitos = lineas.filter((t) => !/^\d{1,2}(?!\d)/.test(t) && !/\d\.\d{2}(?!\d)/.test(t)).map((t) => /(?:\*{2,}|x{2,}|•{2,})[ -]*(\d{4})(?!\d)/.exec(t)?.[1]).find(Boolean);
  if (!digitos) return null;
  const actuales = tarjetas.filter((t) => t.Tipo !== "B" && t.Ultimos4 === digitos);
  return unica(actuales.length ? actuales : tarjetas.filter((t) => t.Tipo !== "B" && esSuNumero(t, digitos)), true);
}
