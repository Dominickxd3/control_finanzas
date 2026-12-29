/* Lectura de estados de cuenta y boletas a partir del texto de un PDF.
   Son propuestas: la persona siempre revisa y confirma antes de guardar. */
import { claveMes, type Descuento } from "./neto.js";

/** Una linea del PDF; los trozos conservan su posicion para distinguir columnas. */
export type Linea = { texto: string; trozos: { texto: string; x: number; fin: number }[] };

const plano = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toUpperCase().replace(/\s+/g, " ").trim();
const centimos = (v: number) => Math.round(v * 100) / 100;

const IMPORTE = /(?<![\d.,])-?(?:\d{1,3}(?:,\d{3})+|\d+)\.\d{2}(?![\d%])(?!\s*%)-?/g;
const aNumero = (s: string) => Number(s.replace(/[,-]/g, "")) * (s.includes("-") ? -1 : 1);
const importes = (s: string) => [...s.matchAll(IMPORTE)].map((m) => aNumero(m[0]));

const MESES = ["ENE", "FEB", "MAR", "ABR", "MAY", "JUN", "JUL", "AGO", "SET", "OCT", "NOV", "DIC"];
const MES = "ENE(?:RO)?|FEB(?:RERO)?|MAR(?:ZO)?|ABR(?:IL)?|MAY(?:O)?|JUN(?:IO)?|JUL(?:IO)?|AGO(?:STO)?|SET(?:IEMBRE)?|SEP(?:TIEMBRE)?|OCT(?:UBRE)?|NOV(?:IEMBRE)?|DIC(?:IEMBRE)?";
const numeroMes = (s: string) => MESES.indexOf(s.slice(0, 3).replace("SEP", "SET")) + 1;

/* ------------------------------ Estado de cuenta ------------------------------ */

const FECHA_TEXTO = new RegExp(`^(\\d{1,2})[ /.-]?(${MES})(?![A-Z])\\.?(?:[ /.-]?(20\\d{2})(?!\\d)|[/.-]?(\\d{2})(?![\\dA-Z/.-]))?`);
const FECHA_NUMERO = /^(\d{1,2})[/-](\d{1,2})(?:[/-](20\d{2}|\d{2}))?(?![\d/-])/;

/** Fecha al inicio del texto. Sin anio, el mas reciente que no quede en el futuro. */
function fechaInicial(s: string, hoy: Date): { fecha: string; resto: string } | null {
  const t = FECHA_TEXTO.exec(s);
  const n = t ? null : FECHA_NUMERO.exec(s);
  const m = t ?? n;
  if (!m) return null;
  const dia = Number(m[1]);
  const mes = t ? numeroMes(t[2]) : Number(m[2]);
  const escrito = t ? (t[3] ?? t[4]) : n![3];
  let anio = escrito ? Number(escrito.length === 2 ? `20${escrito}` : escrito) : hoy.getFullYear();
  if (!escrito && new Date(anio, mes - 1, dia) > hoy) anio--;
  const f = new Date(anio, mes - 1, dia);
  if (f.getMonth() !== mes - 1 || f.getDate() !== dia) return null;
  return { fecha: `${anio}-${String(mes).padStart(2, "0")}-${String(dia).padStart(2, "0")}`, resto: s.slice(m[0].length).trim() };
}

type Columna = "soles" | "dolares" | "cargo" | "abono" | "saldo";
const COLUMNAS: [RegExp, Columna][] = [
  [/DOLARES|US\$|USD/, "dolares"],
  [/SOLES|S\//, "soles"],
  [/CARGO|DEBE|RETIRO/, "cargo"],
  [/ABONO|HABER|DEPOSITO/, "abono"],
  [/SALDO/, "saldo"],
];

/** Encabezado con dos o mas columnas de importes, sin cifras. */
function encabezado(l: Linea): { tipo: Columna; fin: number }[] | null {
  if (importes(l.texto).length) return null;
  const halladas = l.trozos.flatMap((t) => {
    const c = COLUMNAS.find(([re]) => re.test(plano(t.texto)));
    return c ? [{ tipo: c[1], fin: t.fin }] : [];
  });
  return new Set(halladas.map((h) => h.tipo)).size >= 2 ? halladas : null;
}

export type Consumo = {
  Fecha: string;
  Descripcion: string;
  Monto: number;
  Moneda: "PEN" | "USD";
  /** compra; cargo = interes, comision o seguro; abono = pago o devolucion, no es un gasto */
  tipo: "compra" | "cargo" | "abono";
  cuota: string | null;
};

const ABONO = /\bPAGO (?:DE |CON |EN |POR |RECIBIDO|TARJETA|AUTOMATICO|EFECTUADO)|^PAGO$|SU PAGO|GRACIAS|\bABONO|DEVOLUCION|EXTORNO|REEMBOLSO/;
const CARGO = /INTERES|COMISION|DESGRAVAMEN|MEMBRESIA|PENALIDAD|\bPORTES?\b|\bITF\b|\bMORA\b|ENVIO DE ESTADO/;
const OMITIR = /^(?:SALDO|TOTAL|SUBTOTAL|LINEA DE CREDITO|PAGO MINIMO|PAGO TOTAL)\b/;

export function leerEstado(lineas: Linea[], hoy = new Date()): { consumos: Consumo[]; ultimos4: string | null } {
  const consumos: Consumo[] = [];
  let ultimos4: string | null = null;
  let columnas: { tipo: Columna; fin: number }[] | null = null;
  for (const l of lineas) {
    const texto = plano(l.texto);
    ultimos4 ??= /(?:\*{2,}|X{2,}|•{2,})[ -]*(\d{4})(?!\d)/.exec(texto)?.[1] ?? null;
    columnas = encabezado(l) ?? columnas;

    const primera = fechaInicial(texto, hoy);
    if (!primera) continue;
    const segunda = fechaInicial(primera.resto, hoy);
    const Fecha = segunda && segunda.fecha < primera.fecha ? segunda.fecha : primera.fecha; // la del consumo, no la de proceso
    const resto = (segunda ?? primera).resto;

    let monto = 0;
    let columna: Columna | null = null;
    if (columnas) {
      for (const t of l.trozos) {
        const [v] = importes(t.texto);
        if (!v || importes(t.texto).length > 1) continue;
        const cerca = columnas.reduce((a, b) => (Math.abs(b.fin - t.fin) < Math.abs(a.fin - t.fin) ? b : a));
        if (cerca.tipo === "saldo") continue;
        monto = v;
        columna = cerca.tipo;
      }
    }
    if (!monto) monto = importes(resto).filter((v) => v !== 0).at(-1) ?? 0;
    if (!monto) continue;

    const dolares = columna === "dolares" || (columna !== "soles" && /US\$|\bUSD\b/.test(resto));
    const Descripcion = resto.replace(IMPORTE, " ").replace(/(?:US\$|S\/\.?|\bUSD\b|\bPEN\b)/g, " ").replace(/\s+/g, " ").replace(/^[\s\-.*]+|[\s\-*]+$/g, "").slice(0, 255);
    if (!Descripcion || OMITIR.test(Descripcion)) continue;
    const c = /(?<!\d)(\d{1,2}) ?(?:\/|DE) ?(\d{1,2})(?!\d)/.exec(Descripcion);
    consumos.push({
      Fecha,
      Descripcion,
      Monto: centimos(Math.abs(monto)),
      Moneda: dolares ? "USD" : "PEN",
      tipo: monto < 0 || columna === "abono" || ABONO.test(Descripcion) ? "abono" : CARGO.test(Descripcion) ? "cargo" : "compra",
      cuota: c && Number(c[2]) >= 2 && Number(c[1]) >= 1 && Number(c[1]) <= Number(c[2]) ? `${Number(c[1])}/${Number(c[2])}` : null,
    });
  }
  return { consumos, ultimos4 };
}

/* Palabras habituales en los comercios -> nombre de la categoria (database/schema.sql) */
const PISTAS: [RegExp, string][] = [
  [/METROPOLITANO|LINEA 1\b|TREN ELECTRICO/, "TRANSPORTE"], // antes que el supermercado Metro
  [/PLAZA ?VEA|WONG|\bMETRO\b|TOTTUS|VIVANDA|MAKRO|TAMBO|OXXO|\bMASS\b|MARKET|LISTO!?|REPSHOP|BODEGA|RESTAUR|POLLER|CHIFA|CEVICH|CAFE|STARBUCKS|KFC|BEMBOS|MCDONALD|PIZZA|BURGER|RAPPI|PEDIDOSYA|PANADER|PASTELER|HELADER|JUGUER|SANGUCH|CEVICHE|POPEYES|SUBWAY|DOMINO|PAPA JOHN|TANTA|NORKYS|ROKYS|DUNKIN|JUAN VALDEZ|TOSTAO/, "ALIMENTACION"],
  [/UBER|CABIFY|DIDI|INDRIVE|TAXI|REPSOL|PRIMAX|PETROPERU|PECSA|GRIFO|PEAJE|ESTACIONAMIENTO|PARKING|LATAM|SKY AIR|JETSMART|CRUZ DEL SUR|\bOLTURSA|CIVA\b|TERPEL|COPETROL|RUTAS DE LIMA|LAMSAC|YANGO/, "TRANSPORTE"],
  [/ALQUILER|MANTENIMIENTO EDIF|SODIMAC|PROMART|CASAIDEAS/, "VIVIENDA"],
  [/CLARO|MOVISTAR|ENTEL|BITEL|\bWIN\b|SEDAPAL|\bLUZ\b|ENEL|PLUZ|CALIDDA|LUZ DEL SUR|SEDAPAR|\bAWS\b|GOOGLE ONE|ICLOUD|APPLE\.COM/, "SERVICIOS"],
  [/INKAFARMA|MIFARMA|FARMACIA|HOGAR Y SALUD|OPTICA|BODYTECH|BOTICA|CLINICA|HOSPITAL|DENTAL|LABORATORIO|SMART ?FIT|\bGYM\b/, "SALUD"],
  [/UNIVERSIDAD|INSTITUTO|COLEGIO|UDEMY|COURSERA|PLATZI|LIBRERIA|TAI LOY|\bCRISOL\b|ICPNA|BRITANICO|DUOLINGO/, "EDUCACION"],
  [/NETFLIX|SPOTIFY|DISNEY|\bHBO\b|\bMAX\b|YOUTUBE|STEAM|PLAYSTATION|XBOX|NINTENDO|CINEPLANET|CINEMARK|CINEPOLIS|TELETICKET|CRUNCHYROLL|PRIME VIDEO|PARAMOUNT|TWITCH|EPIC GAMES|JOINNUS/, "OCIO"],
];

/** Nombre del comercio sin numeros de local ni de operacion */
const comercio = (descripcion: string) => plano(descripcion).replace(/[^A-Z ]+/g, " ").replace(/\s+/g, " ").trim();

/**
 * Categoria de gasto sugerida: primero la que el usuario ya le puso a ese comercio (la mas reciente),
 * luego por palabras conocidas y, si no, "Otros gastos".
 */
export function sugerirCategoria<C extends { Nombre: string; Tipo: string }>(
  descripcion: string,
  categorias: C[],
  historial: { Descripcion?: string | null; Fecha: string; categoria?: { Nombre: string; Tipo: string } | null }[] = [],
): C | undefined {
  const gastos = categorias.filter((c) => c.Tipo === "G");
  const buscar = (nombre: string) => gastos.find((c) => plano(c.Nombre) === nombre);
  const nombre = comercio(descripcion);
  const usada = nombre.length < 3 ? undefined : historial
    .filter((m) => m.categoria?.Tipo === "G" && comercio(m.Descripcion ?? "") === nombre)
    .sort((a, b) => b.Fecha.localeCompare(a.Fecha))[0]?.categoria?.Nombre;
  const pista = PISTAS.find(([re]) => re.test(plano(descripcion)));
  return (usada ? buscar(plano(usada)) : undefined) ?? (pista && buscar(pista[1])) ?? buscar("OTROS GASTOS");
}

type Registrado = { Monto: number; Fecha: string; categoria?: { Tipo: string } | null };

/** Indices de los consumos que parecen ya registrados: mismo monto y hasta 3 dias de diferencia. */
export function yaRegistrados(consumos: Consumo[], movimientos: Registrado[]): Set<number> {
  const dia = (f: string) => Date.parse(f.slice(0, 10)) / 86_400_000;
  const libres = movimientos.filter((m) => m.categoria?.Tipo === "G");
  const repetidos = new Set<number>();
  consumos.forEach((c, i) => {
    if (c.tipo === "abono" || c.Moneda !== "PEN") return;
    const j = libres.findIndex((m) => Math.abs(m.Monto - c.Monto) < 0.005 && Math.abs(dia(m.Fecha) - dia(c.Fecha)) <= 3);
    if (j < 0) return;
    libres.splice(j, 1); // cada movimiento explica un solo consumo
    repetidos.add(i);
  });
  return repetidos;
}

/* ------------------------------ Boleta de pago ------------------------------ */

const DESCUENTOS: [RegExp, string][] = [
  [/(?:AFP |SPP )?(?:-? ?)?(?:APORTE|FONDO|APORTACION) (?:OBLIGATORI[OA]|(?:DE )?PENSION(?:ES)?)(?: AFP)?/, "AFP aporte"],
  [/COMISION (?:AFP|PORCENTUAL|SOBRE|FLUJO|MIXTA|VARIABLE|%)[A-Z% ]*|AFP COMISION/, "AFP comisión"],
  [/PRIMA (?:DE )?SEGURO(?: AFP)?|SEGURO (?:DE )?INVALIDEZ|AFP (?:PRIMA|SEGURO)/, "AFP seguro"],
  [/\bAFP\b(?! (?:INTEGRA|PRIMA|PROFUTURO|HABITAT)\b)/, "AFP"],
  [/\bONP\b|\bSNP\b|D\.? ?L\.? ?19990/, "ONP"],
  [/(?:RENTA|IMP(?:UESTO)?\.?)[A-Z. ]*(?:QUINTA|5TA|5A|5°)[A-Z. ]*|RENTA (?:DE )?(?:QUINTA|5TA)/, "Renta de quinta"],
  [/PRESTAMOS?/, "Préstamo"],
  [/ADELANTOS?|ANTICIPOS?/, "Adelanto"],
  [/TARDANZAS?/, "Tardanzas"],
  [/INASISTENCIAS?|FALTAS?/, "Faltas"],
  [/ESSALUD ?\+? ?VIDA|\+ ?VIDA|SEGURO (?:DE )?VIDA(?! LEY)/, "Seguro de vida"],
  [/\bEPS\b/, "EPS"],
  [/RET(?:ENCION|\.)? JUDICIAL|JUDICIAL|ALIMENTOS JUD/, "Retención judicial"],
  [/COMEDOR|ALMUERZOS?/, "Comedor"],
  [/COOPERATIVA/, "Cooperativa"],
  [/SINDICATO|CUOTA SINDICAL/, "Sindicato"],
];
/* Los paga la empresa: no se descuentan del sueldo */
const EMPLEADOR = /ESSALUD(?! ?\+? ?VIDA)|\bSCTR\b|SENATI|VIDA LEY|APORTES? (?:DEL )?EMPLEADOR/;
const TOTALES: [RegExp, "ingresos" | "descuentos" | "neto"][] = [
  [/TOTAL (?:DE )?(?:INGRESOS|REMUNERACION(?:ES)?|HABERES)|TOTAL BRUTO/, "ingresos"],
  [/TOTAL (?:DE )?(?:DESCUENTOS|DEDUCCIONES|RETENCIONES)/, "descuentos"],
  [/(?:TOTAL )?NETO(?: (?:A |POR )?(?:PAGAR|RECIBIR|DEPOSITAR|COBRAR|PAGADO))?|TOTAL A (?:PAGAR|RECIBIR|DEPOSITAR)/, "neto"],
];

/* Titulos de seccion, sin importes: dicen a quien corresponde lo que sigue */
const SECCIONES: [RegExp, "ingresos" | "descuentos" | "empresa"][] = [
  [/^(?:\d+[ .-]*)?(?:INGRESOS|REMUNERACIONES|HABERES)$/, "ingresos"],
  [/^(?:\d+[ .-]*)?(?:DESCUENTOS|DEDUCCIONES|RETENCIONES|APORTES? DEL TRABAJADOR)$/, "descuentos"],
  [/^(?:\d+[ .-]*)?APORTES? (?:DEL? )?(?:EMPLEADOR|EMPRESA)$/, "empresa"],
];

export type BoletaLeida = { Mes: string | null; Ingresos: number | null; Descuentos: Descuento[]; Neto: number | null };

function mesBoleta(lineas: string[], hoy: Date): string | null {
  const actual = claveMes(hoy);
  const buscar = (l: string) => {
    const t = new RegExp(`(?<![A-Z])(${MES})(?![A-Z])[ /.-]*(?:DEL? )?(20\\d{2})`).exec(l);
    const n = /(?<![\d/-])(0?[1-9]|1[0-2])[/-](20\d{2})(?!\d)/.exec(l);
    const clave = t ? `${t[2]}-${String(numeroMes(t[1])).padStart(2, "0")}` : n ? `${n[2]}-${n[1].padStart(2, "0")}` : null;
    return clave && clave <= actual ? clave : null;
  };
  for (const l of lineas) if (/PERIODO|\bMES\b|BOLETA|PLANILLA/.test(l) && buscar(l)) return buscar(l);
  for (const l of lineas) if (buscar(l)) return buscar(l);
  return null;
}

export function leerBoleta(origen: Linea[], hoy = new Date()): BoletaLeida {
  const lineas = origen.map((l) => plano(l.texto));
  const total: Partial<Record<"ingresos" | "descuentos" | "neto", number>> = {};
  const hallados = new Map<string, number>();
  let seccion: "ingresos" | "descuentos" | "empresa" | null = null;
  // Muchas boletas traen dos copias en la misma hoja: el mismo concepto y monto se cuenta una vez
  const sumar = (nombre: string, v: number) => {
    if (v && hallados.get(nombre) !== v) hallados.set(nombre, centimos((hallados.get(nombre) ?? 0) + v));
  };

  lineas.forEach((l, i) => {
    const titulo = SECCIONES.find(([re]) => re.test(l));
    if (titulo) {
      seccion = titulo[1];
      return;
    }
    // "Importe total" con las columnas ingresos, descuentos y, a veces, neto
    const juntos = /^(?:IMPORTE TOTAL|TOTAL(?:ES)?)[ :]/.test(l) ? importes(l) : [];
    if (juntos.length >= 2 && !TOTALES.some(([re]) => re.test(l))) {
      total.ingresos ??= juntos[0];
      total.descuentos ??= juntos[1];
      if (juntos[2] !== undefined) total.neto ??= juntos[2];
      seccion = null;
      return;
    }
    const etiquetas = TOTALES.flatMap(([re, clave]) => {
      const m = re.exec(l);
      return m ? [{ clave, en: m.index, fin: m.index + m[0].length }] : [];
    }).sort((a, b) => a.en - b.en);
    if (etiquetas.length) {
      // Los importes van tras cada etiqueta o, en cuadro, en la linea siguiente y en el mismo orden
      const debajo = importes(l).length === 0 ? importes(lineas[i + 1] ?? "") : [];
      etiquetas.forEach((e, k) => {
        const v = debajo.length === etiquetas.length ? debajo[k] : importes(l.slice(e.fin, etiquetas[k + 1]?.en))[0];
        if (v !== undefined) total[e.clave] ??= Math.abs(v);
      });
      seccion = null;
      return;
    }
    if (seccion === "ingresos" || seccion === "empresa") return;
    const cortes: { nombre: string | null; en: number; fin: number }[] = [];
    const agregar = (re: RegExp, nombre: string | null) => {
      const m = re.exec(l);
      if (m && !cortes.some((c) => m.index < c.fin && c.en < m.index + m[0].length)) cortes.push({ nombre, en: m.index, fin: m.index + m[0].length });
    };
    agregar(EMPLEADOR, null);
    for (const [re, nombre] of DESCUENTOS) agregar(re, nombre);
    // En la seccion de descuentos cuenta todo, aunque el concepto no sea de los habituales
    if (seccion === "descuentos" && !cortes.length) {
      const nombre = origen[i].texto.replace(IMPORTE, " ").replace(/[\s:]+/g, " ").trim().toLowerCase();
      if (nombre.length >= 2) sumar((nombre.charAt(0).toUpperCase() + nombre.slice(1)).slice(0, 40), Math.abs(importes(l).at(-1) ?? 0));
      return;
    }
    cortes.sort((a, b) => a.en - b.en);
    cortes.forEach((c, k) => {
      const v = Math.abs(importes(l.slice(c.fin, cortes[k + 1]?.en)).at(-1) ?? 0);
      if (c.nombre) sumar(c.nombre, v);
    });
  });

  const Descuentos: Descuento[] = [...hallados].map(([Nombre, Monto]) => ({ Nombre, Monto }));
  const suma = centimos(Descuentos.reduce((s, d) => s + d.Monto, 0));
  if (total.descuentos && total.descuentos - suma > 0.009) Descuentos.push({ Nombre: "Otros descuentos", Monto: centimos(total.descuentos - suma) });
  const Ingresos = total.ingresos ?? (total.neto !== undefined ? centimos(total.neto + (total.descuentos ?? suma)) : null);
  return { Mes: mesBoleta(lineas, hoy), Ingresos, Descuentos, Neto: total.neto ?? null };
}
