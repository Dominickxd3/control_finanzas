/* Motor de planillas: entiende una boleta de pago a partir del texto y la posicion de un PDF.
   1. Lee pagos, descuentos y aportes por su columna, por su seccion o, sin ellas, por el nombre del concepto.
   2. Clasifica cada concepto con un diccionario y, si se reconoce la empresa, con su plantilla.
   3. Comprueba que todo sume el neto de la boleta; lo que no se reconoce se muestra, no se esconde.
   Son propuestas: la persona siempre puede corregirlas antes de guardar. */
import { z } from "zod";

import { conPunto, IMPORTE, importes, MES, numeroMes, plano, type Linea, type Motivo } from "./documentos.js";
import { parseDate, toDateInputValue } from "./formato.js";
import { claveMes, pagoFinal, type Descuento } from "./neto.js";

const centimos = (v: number) => Math.round(v * 100) / 100;
/** La planilla redondea cada concepto por su cuenta: unos centimos no son un error */
export const REDONDEO = 0.05;

/* ------------------------------ Diccionario ------------------------------ */

/** adelanto: dinero que la persona ya recibio. Se resta del pago final, pero no es una perdida */
type Concepto = { busca: RegExp; nombre: string; adelanto?: true };

const VACACIONES = "Adelanto de vacaciones";
const ANTICIPO = "Anticipo de sueldo";
const DESCUENTOS: Concepto[] = [
  { busca: /(?:AFP |SPP )?(?:-? ?)?(?:APORTE|FONDO|APORTACION) (?:OBLIGATORI[OA]|(?:DE )?PENSION(?:ES)?)(?: AFP)?|AFP (?:- )?(?:APORTE|OBLIGATORI[OA]|FONDO)/, nombre: "AFP aporte" },
  { busca: /COMISION (?:AFP|PORCENTUAL|SOBRE|FLUJO|MIXTA|VARIABLE|%)[A-Z% ]*|AFP (?:- )?COMISION/, nombre: "AFP comisión" },
  { busca: /PRIMA (?:DE )?SEGURO(?: AFP)?|SEGURO (?:DE )?INVALIDEZ|AFP (?:- )?(?:PRIMA|SEGURO)|SEGURO AFP/, nombre: "AFP seguro" },
  { busca: /\bAFP\b(?! (?:INTEGRA|PRIMA|PROFUTURO|HABITAT)\b)/, nombre: "AFP" },
  { busca: /\bONP\b|\bSNP\b|SISTEMA NACIONAL DE PENSIONES|D\.? ?L\.? ?19990/, nombre: "ONP" },
  { busca: /(?:RENTA|IMP(?:UESTO)?\.?)[A-Z. ]*(?:QUINTA|5TA|5A|5°)[A-Z. ]*|RENTA (?:DE )?(?:QUINTA|5TA)|(?:QUINTA|5TA\.?) CAT[A-Z.]*/, nombre: "Renta de quinta" },
  { busca: /PRESTAMOS?/, nombre: "Préstamo" },
  { busca: /(?:ADELANTO|ANTICIPO)S?[A-Z. ]{0,20}VACACION(?:ES)?|VACACION(?:ES)? (?:ADELANTAD|ANTICIPAD|YA PAGAD)AS/, nombre: VACACIONES, adelanto: true },
  { busca: /(?:ADELANTO|ANTICIPO)S?[A-Z. ]{0,20}GRATIF[A-Z.]*/, nombre: "Adelanto de gratificación", adelanto: true },
  { busca: /(?:ADELANTO|ANTICIPO)S?[A-Z. ]{0,20}UTILIDAD(?:ES)?/, nombre: "Adelanto de utilidades", adelanto: true },
  { busca: /(?:ADELANTO|ANTICIPO)S?(?: (?:DE |DEL )?(?:LA )?(?:SALARI(?:AL|O)|SUELDO|HABER(?:ES)?|REMUNERACION(?:ES)?|QUINCENA))?/, nombre: ANTICIPO, adelanto: true },
  { busca: /TARDANZAS?/, nombre: "Tardanzas" },
  { busca: /INASISTENCIAS?|FALTAS?/, nombre: "Faltas" },
  { busca: /ESSALUD ?\+? ?VIDA|\+ ?VIDA|SEGURO (?:DE )?VIDA(?! LEY)/, nombre: "Seguro de vida" },
  { busca: /\bEPS\b/, nombre: "EPS" },
  { busca: /RET(?:ENCION|\.)? JUDICIAL|JUDICIAL|ALIMENTOS JUD/, nombre: "Retención judicial" },
  { busca: /COMEDOR|ALMUERZOS?/, nombre: "Comedor" },
  { busca: /COOPERATIVA/, nombre: "Cooperativa" },
  { busca: /SINDICATO|CUOTA SINDICAL/, nombre: "Sindicato" },
];
/* Solo valen si la boleta los resta: en la columna de pagos, los mismos nombres son un ingreso */
const YA_PAGADO: Concepto[] = [
  { busca: /VACACION/, nombre: VACACIONES, adelanto: true },
  { busca: /GRATIF/, nombre: "Adelanto de gratificación", adelanto: true },
  { busca: /UTILIDAD/, nombre: "Adelanto de utilidades", adelanto: true },
  { busca: /QUINCENA|(?:PAGO|ENTREGA|ABONO)S? A CUENTA|(?:PAGO|ABONO|DEPOSITO) (?:DE |DEL )?(?:SUELDO|HABER(?:ES)?|REMUNERACION(?:ES)?|SALARIO)/, nombre: ANTICIPO, adelanto: true },
];
const INGRESO = /SUELDO|SALARIO|HABER|\bBASICO\b|JORNAL|BONO|BONIF|HORAS? EXTRA|\bH\.? ?E\.?\b|SOBRETIEMPO|FERIADO|DOMINICAL|ASIGNACION|MOVILIDAD|COMISION(?:ES)?(?! (?:AFP|PORC|SOBRE|FLUJO|MIXTA))|PRODUCTIVIDAD|INCENTIVO|REINTEGRO|GRATIF|UTILIDAD|^VACACION|REFRIGERIO|SUBSIDIO|DESCANSO/;
/* Los paga la empresa: no se descuentan del sueldo */
const EMPLEADOR = /ESSALUD(?! ?\+? ?VIDA)|\bSCTR\b|SENATI|VIDA LEY|APORTES? (?:DEL )?EMPLEADOR/;

/* ------------------------------ Plantillas ------------------------------ */

const conLetras = (que: string, min: number, max: number) => z.string().trim().min(min, `${que} debe tener al menos ${min} caracteres`).max(max).regex(/[\p{L}\d]{2}/u, `${que} debe tener letras o números`);
/** Lo propio de una empresa: como se reconoce su boleta y que significan sus conceptos. Manda sobre el diccionario */
export const plantillaSchema = z.object({
  Empresa: conLetras("El nombre de la empresa", 2, 60),
  /** Texto que solo trae la boleta de esa empresa: su razon social o su RUC */
  Detecta: conLetras("El texto que identifica la boleta", 4, 80),
  /** Como empieza el concepto en la boleta y que significa */
  Conceptos: z.array(z.object({ Busca: conLetras("El concepto", 2, 60), Nombre: conLetras("El significado", 2, 40), Adelanto: z.literal(true).optional() })).max(60),
});
export type Plantilla = z.input<typeof plantillaSchema>;
/** Lo escrito se busca tal cual, desde el inicio de una palabra y sin importar tildes ni mayusculas */
const textual = (s: string) => new RegExp(`(?<![A-Z0-9])${plano(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`);
/** El diccionario cubre lo comun: aqui solo va la empresa cuyos nombres digan otra cosa */
export const PLANTILLAS: Plantilla[] = [];

/* ------------------------------ Lectura ------------------------------ */

const TOTALES: [RegExp, "ingresos" | "descuentos" | "aportes" | "neto"][] = [
  [/TOTAL (?:DE )?(?:INGRESOS|REMUNERACION(?:ES)?|HABERES|PAGOS)|TOTAL BRUTO/, "ingresos"],
  [/TOTAL (?:DE )?(?:DESCUENTOS?|DE?SCTOS?\b|DCTOS?\b|DEDUCCIONES|RETENCIONES|EGRESOS)\.?/, "descuentos"],
  [/TOTAL (?:DE )?(?:APORTES|APORTACIONES|CONTRIBUCIONES)(?: (?:DEL? )?(?:EMPLEADOR|EMPRESA|TRABAJADOR))?/, "aportes"],
  [/(?:TOTAL )?(?:NETO|LIQUIDO)(?: (?:A |POR )?(?:PAGAR|RECIBIR|PERCIBIR|DEPOSITAR|COBRAR|PAGADO))?|TOTAL (?:CTS )?A (?:PAGAR|RECIBIR|DEPOSITAR)|(?:MONTO|IMPORTE|TOTAL) (?:A )?DEPOSITA(?:R|DO)/, "neto"],
];

type Lado = "ingresos" | "descuentos" | "empresa";
/* Titulos de seccion, sin importes: dicen a quien corresponde lo que sigue */
const SECCIONES: [RegExp, Lado][] = [
  [/^(?:\d+[ .-]*)?(?:INGRESOS|REMUNERACIONES|HABERES)$/, "ingresos"],
  [/^(?:\d+[ .-]*)?(?:DESCUENTOS|DSCTOS\.?|DEDUCCIONES|RETENCIONES|APORTES? DEL TRABAJADOR)$/, "descuentos"],
  [/^(?:\d+[ .-]*)?APORTES? (?:DEL? )?(?:EMPLEADOR|EMPRESA)$/, "empresa"],
];
/* Lo mismo, pero lado a lado en una sola linea */
const COLUMNAS: [RegExp, Lado][] = [
  [/^(?:\d+[ .-]*)?(?:(?:APORTES?|APORTACIONES|CONTRIBUCIONES|CARGAS?)\b.*)?\b(?:EMPLEADOR|EMPRESA|PATRONAL(?:ES)?)\b/, "empresa"],
  [/^(?:\d+[ .-]*)?(?:DESCUENTOS?|DE?SCTOS?|DCTOS?|DEDUCCIONES|RETENCIONES|EGRESOS|APORTES? (?:DEL? )?TRABAJADOR)\b/, "descuentos"],
  [/^(?:\d+[ .-]*)?(?:INGRESOS|REMUNERACIONES|HABERES|PAGOS)\b/, "ingresos"],
  [/^(?:\d+[ .-]*)?(?:APORTES|APORTACIONES|CONTRIBUCIONES)\b/, "empresa"],
];
type Trozo = Linea["trozos"][number];
type Columnas = { lados: (Trozo & { lado: Lado })[]; /** Un solo concepto a la izquierda y un importe por columna */ unConcepto: boolean };

function columnas(l: Linea): Columnas | null {
  if (importes(l.texto).length) return null;
  // Un titulo puede venir partido en palabras
  const juntos: Trozo[] = [];
  for (const t of l.trozos) {
    const previo = juntos.at(-1);
    if (previo && t.x - previo.fin < 6) Object.assign(previo, { texto: `${previo.texto} ${t.texto}`, fin: t.fin });
    else juntos.push({ ...t });
  }
  const lados = juntos.flatMap((t) => {
    const c = t.texto.length <= 45 && COLUMNAS.find(([re]) => re.test(plano(t.texto)));
    return c ? [{ ...t, lado: c[1] }] : [];
  });
  const distintos = new Set(lados.map((c) => c.lado));
  if (distintos.size < 2 || !distintos.has("descuentos") || distintos.size !== lados.length) return null;
  return { lados, unConcepto: juntos.filter((t) => /^(?:CONCEPTOS?|DESCRIPCION|DETALLE)\b/.test(plano(t.texto))).length === 1 };
}

type Parte = { nombre: string; monto: number; /** Donde empieza el nombre, y el importe */ x: number; en: number; fin: number };
/** "concepto importe concepto importe": cada importe con el texto que lo precede */
function partes(l: Linea): Parte[] {
  const salida: Parte[] = [];
  let nombre = "";
  let x: number | null = null;
  for (const t of l.trozos) {
    const lugar = (i: number) => t.x + ((t.fin - t.x) * i) / Math.max(1, t.texto.length);
    let desde = 0;
    const sumar = (hasta: number) => {
      const texto = t.texto.slice(desde, hasta).replace(/S\/\.?/g, " ").trim();
      if (!/\p{L}/u.test(texto)) return;
      x ??= lugar(desde);
      nombre = `${nombre} ${texto}`.trim();
    };
    for (const m of t.texto.matchAll(IMPORTE)) {
      sumar(m.index);
      desde = m.index + m[0].length;
      salida.push({ nombre, monto: Math.abs(importes(m[0])[0] ?? 0), x: x ?? lugar(m.index), en: lugar(m.index), fin: lugar(desde) });
      nombre = "";
      x = null;
    }
    sumar(t.texto.length);
  }
  return salida;
}

function ladoDe({ lados, unConcepto }: Columnas, p: Parte): Lado {
  const lejos = (c: Trozo) => {
    const [a, b] = unConcepto ? [p.en, p.fin] : [p.x, p.fin];
    return Math.min(Math.abs(c.x - a), Math.abs(c.fin - b), Math.abs((c.x + c.fin) / 2 - (a + b) / 2));
  };
  return lados.reduce((a, b) => (lejos(b) < lejos(a) ? b : a)).lado;
}

const limpio = (nombre: string) => {
  const s = nombre.replace(/\s*[–-]\s*ley\b.*$|\(.*$/i, "").replace(/(?:^|\s)[\d.,:%°()/-]+(?=\s|$)/g, " ").replace(/[\s:*]+/g, " ").trim().toLowerCase();
  if (s.length < 4 && /\d-\d/.test(nombre)) return nombre.replace(/^\s*\d{2,4}\s+/, "").trim().slice(0, 40); // "D.U 037-94": el numero es el nombre
  const corto = s.length > 40 ? s.slice(0, 41).replace(/\s\S*$/, "").replace(/ (?:y|de|del|la|por|con)$/, "").slice(0, 40) : s;
  return corto.charAt(0).toUpperCase() + corto.slice(1);
};

type Fila = { lado: Lado; Nombre: string; Monto: number; Adelanto?: true };
type Lectura = { filas: Fila[]; /** Importes con nombre que no se sabe de que lado van */ sueltos: { Nombre: string; Monto: number }[] };

function leerFilas(origen: Linea[], plantilla: Plantilla | undefined, porPosicion: boolean, /** Dos conceptos por linea dentro de cada seccion, como en las boletas del Estado */ dobles = false): Lectura {
  const propios: Concepto[] = (plantilla?.Conceptos ?? []).map((c) => ({ busca: textual(c.Busca), nombre: c.Nombre, adelanto: c.Adelanto }));
  const filas: Fila[] = [];
  const sueltos: Lectura["sueltos"] = [];
  let seccion: Lado | null = null;
  let tabla: Columnas | null = null;

  const anotar = (lado: Lado, nombre: string, Monto: number) => {
    const n = plano(nombre);
    if (!Monto || /^(?:IMPORTE )?TOTAL/.test(n)) return;
    if (EMPLEADOR.test(n)) return void filas.push({ lado: "empresa", Nombre: limpio(nombre), Monto });
    if (lado !== "descuentos") return void filas.push({ lado, Nombre: limpio(nombre) || "Otro concepto", Monto });
    const c = [...propios, ...DESCUENTOS, ...YA_PAGADO].find((d) => d.busca.test(n));
    filas.push({ lado, Nombre: c?.nombre ?? (limpio(nombre).length > 1 ? limpio(nombre) : "Otros descuentos"), Monto, ...(c?.adelanto ? { Adelanto: true } : {}) });
  };

  for (const l of origen) {
    const texto = plano(l.texto);
    const titulo = SECCIONES.find(([re]) => re.test(texto));
    if (titulo) { seccion = titulo[1]; tabla = null; continue; }
    const nuevas = porPosicion ? columnas(l) : null;
    if (nuevas) { tabla = nuevas; seccion = null; continue; }
    const totales = TOTALES.filter(([re]) => re.test(texto));
    if (totales.some(([, t]) => t === "neto") || totales.length > 1 || /^(?:IMPORTE TOTAL|TOTAL(?:ES)?)[ :]+(?:S\/\.? ?)?[\d.]/.test(texto)) { seccion = null; tabla = null; continue; }

    if (tabla) {
      const fila: { lado: Lado; nombre: string; monto: number }[] = [];
      for (const p of partes(l)) {
        const lado = ladoDe(tabla, p);
        const previa = fila.at(-1);
        // Sin nombre: antes iba una cantidad (dias, horas) y este es el importe, o es la otra columna del mismo concepto
        if (!p.nombre && previa && (previa.lado === lado || !tabla.unConcepto)) previa.monto = p.monto;
        else fila.push({ lado, nombre: p.nombre || (previa?.nombre ?? ""), monto: p.monto });
      }
      for (const f of fila) anotar(f.lado, f.nombre, f.monto);
      continue;
    }
    if (totales.length) { seccion = null; continue; }
    if (seccion) {
      // El ultimo importe de la linea es el del concepto
      const v = partes(l);
      const nombre = v.map((p) => p.nombre).join(" ").trim();
      if (dobles && v.length > 1 && v.every((p) => p.nombre)) for (const p of v) anotar(seccion, p.nombre, p.monto);
      else if (v.length && nombre) anotar(seccion, nombre, v.at(-1)!.monto);
      continue;
    }
    // Sin columnas ni secciones: por el nombre de cada concepto
    const cortes: { c: Concepto | null; en: number; fin: number }[] = [];
    const agregar = (re: RegExp, c: Concepto | null) => {
      const m = re.exec(texto);
      if (m && !cortes.some((k) => m.index < k.fin && k.en < m.index + m[0].length)) cortes.push({ c, en: m.index, fin: m.index + m[0].length });
    };
    agregar(EMPLEADOR, null);
    for (const c of [...propios, ...DESCUENTOS]) agregar(c.busca, c);
    cortes.sort((a, b) => a.en - b.en);
    cortes.forEach(({ c, fin }, k) => {
      const Monto = Math.abs(importes(texto.slice(fin, cortes[k + 1]?.en)).at(-1) ?? 0);
      if (c && Monto) filas.push({ lado: "descuentos", Nombre: c.nombre, Monto, ...(c.adelanto ? { Adelanto: true } : {}) });
    });
    for (const p of partes(l)) {
      const n = plano(p.nombre);
      if (n && p.monto && !INGRESO.test(n) && !EMPLEADOR.test(n) && ![...propios, ...DESCUENTOS].some((d) => d.busca.test(n))) sueltos.push({ Nombre: p.nombre, Monto: p.monto });
    }
  }
  return { filas, sueltos };
}

/* ------------------------------ Conciliacion del documento ------------------------------ */

const suma = (l: { Monto: number }[]) => centimos(l.reduce((s, f) => s + f.Monto, 0));
const mismos = (f: Fila | { Nombre: string; Monto: number }) => `${f.Nombre}|${f.Monto}`;

/**
 * Muchas boletas traen dos copias en la misma hoja, pero dos faltas del mismo monto son dos descuentos.
 * Se prueban las tres lecturas y manda la que cuadre con el total.
 */
function copias(filas: Fila[]): Fila[][] {
  const veces = new Map<string, Fila[]>();
  for (const f of filas) veces.set(mismos(f), [...(veces.get(mismos(f)) ?? []), f]);
  const grupos = [...veces.values()];
  const mitad = grupos.every((g) => g.length % 2 === 0) ? [grupos.flatMap((g) => g.slice(0, g.length / 2))] : [];
  return [...mitad, grupos.map((g) => g[0]), filas];
}

/** Los unicos importes sin clasificar que completan la diferencia. Si hay mas de una forma, no se adivina. */
function completar(sueltos: Lectura["sueltos"], falta: number): Lectura["sueltos"] | null {
  const lista = [...new Map(sueltos.map((s) => [mismos(s), s])).values()].filter((s) => s.Monto <= falta + 0.005).slice(0, 25);
  for (let n = 1; n <= 3; n++) {
    const formas: Lectura["sueltos"][] = [];
    const buscar = (desde: number, elegidos: Lectura["sueltos"]) => {
      if (elegidos.length === n) { if (Math.abs(suma(elegidos) - falta) < 0.005) formas.push(elegidos); return; }
      for (let i = desde; i < lista.length; i++) buscar(i + 1, [...elegidos, lista[i]]);
    };
    buscar(0, []);
    if (formas.length) return formas.length === 1 ? formas[0] : null;
  }
  return null;
}

/** El mismo concepto en varias lineas se junta */
function juntar(filas: Fila[]): Descuento[] {
  const m = new Map<string, Descuento>();
  for (const { Nombre, Monto, Adelanto } of filas) {
    const previo = m.get(Nombre);
    if (previo) previo.Monto = centimos(previo.Monto + Monto);
    else m.set(Nombre, { Nombre, Monto, ...(Adelanto ? { Adelanto } : {}) });
  }
  return [...m.values()];
}

/** M: sueldo del mes, G: gratificacion, C: CTS */
export type TipoBoleta = "M" | "G" | "C";
export type BoletaLeida = {
  Tipo: TipoBoleta; Mes: string | null; Ingresos: number | null; /** Con Adelanto: lo que ya recibio antes */ Descuentos: Descuento[];
  /** Lo que la boleta dice que se paga al final */ Neto: number | null;
  /** Detalle de los ingresos y lo que paga la empresa: solo para mostrarlo */ Pagos?: Descuento[]; Aportes?: Descuento[]; Empresa?: string;
};
/** Nombre de lo que la boleta resta y no se pudo identificar */
export const SIN_IDENTIFICAR = "Sin identificar";

function mesBoleta(lineas: string[], hoy: Date): string | null {
  const actual = claveMes(hoy);
  const buscar = (l: string) => {
    const t = new RegExp(`(?<![A-Z])(${MES})(?![A-Z])[ /.-]*(?:DEL? )?(20\\d{2})`).exec(l);
    const n = /(?<![\d/-])(0?[1-9]|1[0-2])[/-](20\d{2})(?!\d)/.exec(l);
    const clave = t ? `${t[2]}-${String(numeroMes(t[1])).padStart(2, "0")}` : n ? `${n[2]}-${n[1].padStart(2, "0")}` : null;
    return clave && clave <= actual ? clave : null;
  };
  const titulo = (l: string) => /PERIODO|\bMES\b|BOLETA|PLANILLA/.test(l);
  for (const l of lineas) if (titulo(l) && buscar(l)) return buscar(l);
  // "Del 01/11/2026 al 30/11/2026" o "Nov-26"
  for (const l of lineas) {
    const d = /\d{1,2}[/.-]\d{1,2}[/.-]20\d{2} ?(?:AL?|HASTA(?: EL)?|-) ?\d{1,2}[/.-](\d{1,2})[/.-](20\d{2})/.exec(l);
    const c = d ? null : titulo(l) ? new RegExp(`(?<![A-Z])(${MES})[/.' -]+(\\d{2})(?![\\d/.,])`).exec(l) : null;
    const clave = d ? `${d[2]}-${d[1].padStart(2, "0")}` : c ? `20${c[2]}-${String(numeroMes(c[1])).padStart(2, "0")}` : null;
    if (clave && clave <= actual) return clave;
  }
  // "Mes: Noviembre   Año: 2026"
  for (const l of lineas) {
    const s = new RegExp(`\\bMES[ :]+(${MES})(?![A-Z]).*\\bA(?:N|NI)O[ :]+(20\\d{2})`).exec(l);
    const clave = s && `${s[2]}-${String(numeroMes(s[1])).padStart(2, "0")}`;
    if (clave && clave <= actual) return clave;
  }
  for (const l of lineas) if (buscar(l)) return buscar(l);
  return null;
}

const GRATIFICACION = /\bGRATIF(?:ICACION(?:ES)?)?\b|\bBONIF[A-Z.]* EXTRA[A-Z.]*/;
const CTS = /\bC\.? ?T\.? ?S\b|COMPENSACION (?:POR )?TIEMPO (?:DE )?SERVICIOS?/;

/**
 * De que es la boleta. Manda el dinero: es de gratificacion o CTS si casi todo lo pagado es eso. Una boleta
 * mensual puede traer la gratificacion junto al sueldo, y casi todas nombran la cuenta CTS. Sin importes, el titulo.
 */
function tipoBoleta(lineas: string[], pagado: number | null): { tipo: TipoBoleta; monto: number } {
  const suma = (concepto: RegExp) => {
    const vistos = new Map<string, number>(); // dos copias en la misma hoja cuentan una vez
    for (const l of lineas) {
      const marcas = [...l.matchAll(new RegExp(concepto, "g"))];
      marcas.forEach((m, k) => {
        const v = importes(l.slice(m.index + m[0].length, marcas[k + 1]?.index))[0];
        if (v && v > 0) vistos.set(`${m[0]}|${v}`, v);
      });
    }
    return centimos([...vistos.values()].reduce((s, v) => s + v, 0));
  };
  const titulo = (concepto: RegExp) => lineas.some((l) => concepto.test(l) && !importes(l).length && !/CUENTA|\bCTA\b|ENTIDAD|BANCO|PROVISION/.test(l)
    && (l.search(concepto) === 0 || /^(?:BOLETA|PLANILLA|PERIODO|LIQUIDACION|CONSTANCIA|CERTIFICADO|HOJA|DEPOSITO|PAGO|TIPO)\b/.test(l)));
  const cts = suma(CTS);
  const grati = suma(GRATIFICACION);
  const casiTodo = (v: number) => !!pagado && v >= pagado * 0.9;
  if (casiTodo(cts) || (titulo(CTS) && !lineas.some((l) => /DIAS (?:TRABAJADOS|LABORADOS)/.test(l)))) return { tipo: "C", monto: cts };
  if (casiTodo(grati) || (!grati && titulo(GRATIFICACION))) return { tipo: "G", monto: grati };
  return { tipo: "M", monto: 0 };
}

/** Mes en que se paga: el periodo que se computa termina ahi. La CTS se deposita al mes siguiente (mayo y noviembre). */
function mesExtra(lineas: string[], tipo: TipoBoleta, hoy: Date): string | null {
  const actual = claveMes(hoy);
  const fin = lineas.filter((l) => /PERIODO|\bMES\b|BOLETA|PLANILLA|SEMESTRE|\bDEL?\b.*\bAL\b/.test(l) || GRATIFICACION.test(l) || CTS.test(l)).flatMap((l) => [
    ...[...l.matchAll(new RegExp(`(?<![A-Z])(${MES})(?![A-Z])[ /.-]*(?:DEL? )?(20\\d{2})`, "g"))].map((m) => `${m[2]}-${String(numeroMes(m[1])).padStart(2, "0")}`),
    ...[...l.matchAll(/(?<!\d)(?:\d{1,2}[/-])?(0?[1-9]|1[0-2]) ?[/-] ?(20\d{2})(?!\d)/g)].map((m) => `${m[2]}-${m[1].padStart(2, "0")}`),
  ]).filter((c) => c <= actual).sort().at(-1);
  if (!fin) return mesBoleta(lineas, hoy);
  const siguiente = fin.replace(/-(04|10)$/, (_, m: string) => `-${String(Number(m) + 1).padStart(2, "0")}`);
  return tipo === "C" && siguiente <= actual ? siguiente : fin;
}

/** Sin un solo decimal en toda la boleta: los enteros sueltos son los montos. Los codigos (0121) y el DNI no */
function conDecimales(lineas: Linea[]): Linea[] {
  if (lineas.some((l) => importes(l.texto).length)) return lineas;
  return lineas.map((l) => {
    const trozos = l.trozos.map((t, i) => (i && /^(?:S\/\.? ?)?(?:[1-9]\d{0,2}(?:,\d{3})|[1-9]\d{1,4})$/.test(t.texto.trim()) ? { ...t, texto: `${t.texto.trim()}.00` } : t));
    return { ...l, trozos, texto: trozos.map((t) => t.texto).join(" ") };
  });
}

export function leerBoleta(original: Linea[], hoy = new Date(), plantillas = PLANTILLAS): BoletaLeida {
  const origen = conDecimales(conPunto(original));
  const lineas = origen.map((l) => plano(l.texto));
  const plantilla = plantillas.find((p) => lineas.some((l) => textual(p.Detecta).test(l)));
  const total: Partial<Record<(typeof TOTALES)[number][1], number>> = {};
  lineas.forEach((l, i) => {
    // "Importe total" con las columnas ingresos, descuentos y, a veces, neto
    const juntos = /^(?:IMPORTE TOTAL|TOTAL(?:ES)?)[ :]/.test(l) ? importes(l) : [];
    if (juntos.length >= 2 && !TOTALES.some(([re]) => re.test(l))) {
      total.ingresos ??= juntos[0];
      total.descuentos ??= juntos[1];
      // Tras ingresos y descuentos puede venir el neto o lo que aporta la empresa
      if (juntos[2] !== undefined && Math.abs(juntos[0] - juntos[1] - juntos[2]) <= REDONDEO) total.neto ??= juntos[2];
      return;
    }
    const etiquetas = TOTALES.flatMap(([re, clave]) => {
      const m = re.exec(l);
      return m ? [{ clave, en: m.index, fin: m.index + m[0].length }] : [];
    }).sort((a, b) => a.en - b.en);
    // Los importes van tras cada etiqueta o, en cuadro, en la linea siguiente y en el mismo orden
    const debajo = etiquetas.length && importes(l).length === 0 ? importes(lineas[i + 1] ?? "") : [];
    etiquetas.forEach((e, k) => {
      const v = debajo.length === etiquetas.length ? debajo[k] : importes(l.slice(e.fin, etiquetas[k + 1]?.en))[0];
      if (v !== undefined) total[e.clave] ??= Math.abs(v);
    });
  });

  // Lo que deben sumar los descuentos, segun la propia boleta
  const esCts = tipoBoleta(lineas, total.ingresos ?? total.neto ?? null).tipo === "C";
  const esperado = total.ingresos !== undefined && total.neto !== undefined && !esCts ? centimos(total.ingresos - total.neto) : total.descuentos;
  const lecturas = [leerFilas(origen, plantilla, true), leerFilas(origen, plantilla, false), leerFilas(origen, plantilla, true, true)];
  const opciones = lecturas.flatMap(({ filas, sueltos }) => copias(filas.filter((f) => f.lado === "descuentos")).map((d) => ({ d, sueltos })));
  let elegidas = opciones[0].d;
  if (esperado !== undefined) {
    const cuadra = opciones.find(({ d }) => Math.abs(suma(d) - esperado) <= REDONDEO);
    const completa = cuadra ? null : opciones.flatMap(({ d, sueltos }) => {
      const faltan = suma(d) < esperado ? completar(sueltos, centimos(esperado - suma(d))) : null;
      if (!faltan) return [];
      return [[...d, ...faltan.map((s): Fila => {
        const c = YA_PAGADO.find((y) => y.busca.test(plano(s.Nombre)));
        return { lado: "descuentos", Nombre: c?.nombre ?? limpio(s.Nombre), Monto: s.Monto, ...(c ? { Adelanto: true } : {}) };
      })]];
    })[0];
    const parcial = opciones.filter(({ d }) => suma(d) < esperado).sort((a, b) => suma(b.d) - suma(a.d))[0]?.d;
    elegidas = cuadra?.d ?? completa ?? parcial ?? elegidas;
    const resto = centimos(esperado - suma(elegidas));
    // Se muestra lo que falta: el neto nunca queda por encima del de la boleta
    if (resto > 0) elegidas = [...elegidas, { lado: "descuentos", Nombre: resto <= REDONDEO ? "Redondeo" : SIN_IDENTIFICAR, Monto: resto }];
  }
  const Descuentos = juntar(elegidas);

  const leidos = total.ingresos ?? (total.neto !== undefined ? centimos(total.neto + (total.descuentos ?? suma(Descuentos))) : null);
  const { tipo: Tipo, monto } = tipoBoleta(lineas, leidos);
  // En la CTS, el total de remuneraciones es la base del calculo, no lo depositado
  const Ingresos = Tipo !== "C" ? leidos : total.neto !== undefined ? centimos(total.neto + suma(Descuentos)) : monto || leidos;
  // El detalle se muestra solo si esta completo
  const Pagos = [lecturas[0], lecturas[2]].flatMap((x) => copias(x.filas.filter((f) => f.lado === "ingresos"))).find((p) => p.length && Ingresos !== null && Math.abs(suma(p) - Ingresos) <= REDONDEO);
  const Aportes = copias(lecturas[0].filas.filter((f) => f.lado === "empresa"))[0];
  return {
    Tipo, Mes: Tipo === "M" ? mesBoleta(lineas, hoy) : mesExtra(lineas, Tipo, hoy), Ingresos, Descuentos, Neto: total.neto ?? null,
    ...(Pagos ? { Pagos: juntar(Pagos), ...(Aportes.length ? { Aportes: juntar(Aportes) } : {}) } : {}), ...(plantilla ? { Empresa: plantilla.Empresa } : {}),
  };
}

/* ------------------------------ Conciliacion con los ingresos ------------------------------ */

type Ingreso = { Id?: number; Descripcion?: string | null; Monto: number; Fecha: string | Date; categoria?: { Tipo: string } | null };
/** Como se llama el ingreso que registra la boleta por cada pago */
export const textoIngreso = (pago: string, mes: string) => `${pago} según boleta ${mes.slice(5)}/${mes.slice(0, 4)}`;

/**
 * Busca los depositos de una boleta entre los ingresos ya registrados: cada adelanto y el pago final.
 * Cuadran por monto exacto y fecha cercana al mes; un ingreso vale para un solo pago. Varios posibles: `coinciden` los trae todos.
 */
export function conciliarBoleta<M extends Ingreso>(b: { Mes: string; Ingresos: number; Descuentos: Descuento[] }, movimientos: M[], enlazado?: number | null) {
  const [a, m] = b.Mes.split("-").map(Number);
  const dia = (x: M) => toDateInputValue(parseDate(x.Fecha));
  const libres = new Set(movimientos.filter((x) => x.categoria?.Tipo === "I" && x.Id !== enlazado));
  const buscar = (Nombre: string, Monto: number, desde: string, hasta: string) => {
    const propio = [...libres].find((x) => x.Descripcion === textoIngreso(Nombre, b.Mes));
    const coinciden = propio ? [propio] : [...libres].filter((x) => Math.abs(x.Monto - Monto) < 0.005 && dia(x) >= desde && dia(x) <= hasta);
    if (coinciden[0]) libres.delete(coinciden[0]);
    return { Nombre, Monto, coinciden };
  };
  const fecha = (mes: number, d: number) => toDateInputValue(new Date(a, mes, d));
  const adelantos = b.Descuentos.filter((d) => d.Adelanto).map((d) => buscar(d.Nombre, d.Monto, fecha(m - 2, 15), fecha(m, 0)));
  const final = buscar("Sueldo", pagoFinal(b.Ingresos, b.Descuentos), fecha(m - 1, 16), fecha(m, 10));
  return { adelantos, final, /** Ingresos que no son de ningun pago de esta boleta */ otros: [...libres] };
}

/** Que le falta a una boleta leida. null: esta completa y suma */
export function motivoBoleta(b: BoletaLeida): Motivo | null {
  if (b.Ingresos === null || b.Neto === null) return "SIN_MONTOS";
  if (!b.Mes) return "SIN_MES";
  if (b.Descuentos.some((d) => d.Nombre === SIN_IDENTIFICAR)) return "SIN_IDENTIFICAR";
  return Math.abs(pagoFinal(b.Ingresos, b.Descuentos) - b.Neto) > REDONDEO + 0.001 ? "NO_SUMA" : null;
}
