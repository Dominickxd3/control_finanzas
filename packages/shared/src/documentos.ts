/* Lectura de estados de cuenta y boletas a partir del texto de un PDF.
   Son propuestas: la persona siempre revisa y confirma antes de guardar. */
import { leerHora } from "./formato.js";
import { entra, claveMes, esPagoTarjeta, type Descuento } from "./neto.js";

/** Una linea del PDF; los trozos conservan su posicion para distinguir columnas. */
export type Linea = { texto: string; trozos: { texto: string; x: number; fin: number }[] };

export const plano = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toUpperCase().replace(/\s+/g, " ").trim();
const centimos = (v: number) => Math.round(v * 100) / 100;

/** Tambien ".96": el BCP omite el cero */
const IMPORTE = /(?<![\d.,])-?(?:\d{1,3}(?:,\d{3})+|\d+|(?<=^|[\s-]))\.\d{2}(?![\d%])(?!\s*%)-?/g;
const aNumero = (s: string) => Number(s.replace(/[,-]/g, "")) * (s.includes("-") ? -1 : 1);
const importes = (s: string) => [...s.matchAll(IMPORTE)].map((m) => aNumero(m[0]));

const MESES = ["ENE", "FEB", "MAR", "ABR", "MAY", "JUN", "JUL", "AGO", "SET", "OCT", "NOV", "DIC"];
const MES = "JAN|APR|AUG|DEC|ENE(?:RO)?|FEB(?:RERO)?|MAR(?:ZO)?|ABR(?:IL)?|MAY(?:O)?|JUN(?:IO)?|JUL(?:IO)?|AGO(?:STO)?|SET(?:IEMBRE)?|SEP(?:TIEMBRE)?|OCT(?:UBRE)?|NOV(?:IEMBRE)?|DIC(?:IEMBRE)?";
const EN_INGLES: Record<string, string> = { JAN: "ENE", APR: "ABR", AUG: "AGO", DEC: "DIC", SEP: "SET" };
const numeroMes = (s: string) => MESES.indexOf(EN_INGLES[s.slice(0, 3)] ?? s.slice(0, 3)) + 1;

/* ------------------------------ Estado de cuenta ------------------------------ */

const FECHA_TEXTO = new RegExp(`^(\\d{1,2})(?:[ /.-]| DE )?(${MES})(?![A-Z])\\.?(?:(?:[ /.-]| DEL? )?(20\\d{2})(?!\\d)|[/.-]?(\\d{2})(?![\\dA-Z/.-]))?`);
const FECHA_NUMERO = /^(\d{1,2})[/.-](\d{1,2})(?:[/.-](20\d{2}|\d{2}))?(?![\d/.-])/;

/** Fecha al inicio del texto. Sin anio, el mas reciente que no quede en el futuro. */
function fechaInicial(s: string, hoy: Date): { fecha: string; resto: string; conAnio: boolean } | null {
  s = s.replace(/^(20\d{2})[/-](\d{2})[/-](\d{2})(?!\d)/, "$3/$2/$1"); // 2026-12-15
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
  return { fecha: `${anio}-${String(mes).padStart(2, "0")}-${String(dia).padStart(2, "0")}`, resto: s.slice(m[0].length).trim(), conAnio: !!escrito };
}

const FECHA_COMPLETA = new RegExp(`(?<!\\d)(\\d{1,2})(?:[/.-](\\d{1,2})[/.-](20\\d{2}|\\d{2})(?![\\d/-])|[ /.-]*(?:DE )?(${MES})(?![A-Z])(?:[ /.,-]*(?:DEL? )?(20\\d{2})(?!\\d)|[/.-](\\d{2})(?![\\d.,])))`, "g");
const CORTE = /CORTE|CIERRE|PERIODO|FACTURACION/;
const PAGO = /DIA DE PAGO|FECHA (?:LIMITE )?DE PAGO|VENCIMIENTO/;

const fechasCompletas = (s = "") =>
  [...s.matchAll(FECHA_COMPLETA)].flatMap((m) => {
    const mes = m[4] ? numeroMes(m[4]) : Number(m[2]);
    const anio = Number((m[3] ?? m[5] ?? m[6]).padStart(4, "20"));
    const f = new Date(anio, mes - 1, Number(m[1]));
    return f.getMonth() === mes - 1 ? [f.getTime()] : [];
  });

/** Fecha de corte (o, si no aparece, la de pago) escrita con anio: ubica en su anio los consumos que no lo traen. */
function fechaDelEstado(lineas: string[], hoy: Date): Date | null {
  const fechas = fechasCompletas;
  for (const re of [CORTE, PAGO]) {
    for (const [i, l] of lineas.entries()) {
      if (!re.test(l) || /PROXIM|MEMBRESIA/.test(l) || fechaInicial(l, hoy)) continue;
      const aqui = fechas(l);
      // en cuadro, la fecha va debajo; el BCP deja una linea entre el titulo y las fechas
      const debajo = fechas(lineas[i + 1]);
      const halladas = aqui.length ? aqui : debajo.length || re === PAGO ? debajo : fechas(lineas[i + 2]);
      if (halladas.length) return new Date(Math.min(Math.max(...halladas), hoy.getTime()));
    }
  }
  return null;
}

/** "01/06/25 AL 30/06/25": periodo de un estado, en milisegundos */
function rango(texto: string, hoy: Date): { desde: number; hasta: number } | null {
  if (/PROXIM|MEMBRESIA/.test(texto) || importes(texto).length || fechaInicial(texto, hoy)) return null;
  const f = fechasCompletas(texto);
  const dias = f.length === 2 ? (f[1] - f[0]) / 86_400_000 : 0;
  return dias >= 20 && dias <= 100 ? { desde: f[0], hasta: Math.min(f[1], hoy.getTime()) } : null;
}

/** El banco puede entregar varios meses en un solo PDF: cada tramo empieza donde cambia el periodo. */
function separarEstados(lineas: Linea[], hoy: Date): { lineas: Linea[]; hasta: Date }[] {
  const tramos: { lineas: Linea[]; hasta: Date }[] = [];
  let previas: Linea[] = [];
  let clave = "";
  for (const l of lineas) {
    const r = rango(plano(l.texto), hoy);
    if (r && `${r.desde}:${r.hasta}` !== clave) {
      clave = `${r.desde}:${r.hasta}`;
      tramos.push({ lineas: previas, hasta: new Date(r.hasta) });
      previas = [];
    }
    (tramos.at(-1)?.lineas ?? previas).push(l);
  }
  return tramos;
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

const columnaDe = (columnas: { tipo: Columna; fin: number }[], fin: number): Columna => columnas.reduce((a, b) => (Math.abs(b.fin - fin) < Math.abs(a.fin - fin) ? b : a)).tipo;

export type Celda = string | number | boolean | Date | null | undefined;
const TITULOS = { fecha: /FECHA/, monto: /MONTO|IMPORTE|CARGO|ABONO|DEBE|HABER|RETIRO|DEPOSITO/, saldo: /SALDO/, tipo: /TIPO|OPERACION|MOVIMIENTO/, origen: /ORIGEN|REMITENTE/, destino: /DESTINO|BENEFICIARIO/ };

/**
 * Filas de un Excel como si fueran lineas de un PDF: "fecha descripcion importe", cada columna en su posicion.
 * Con titulos (Fecha, Monto...) usa solo esas columnas; sin ellos, toma cada fila completa.
 */
export function lineasDeTabla(filas: Celda[][]): Linea[] {
  const dos = (n: number) => String(n).padStart(2, "0");
  const enTexto = (v: Celda) => (v instanceof Date ? `${dos(v.getUTCDate())}/${dos(v.getUTCMonth() + 1)}/${v.getUTCFullYear()}${v.getTime() % 86_400_000 ? ` ${dos(v.getUTCHours())}:${dos(v.getUTCMinutes())}` : ""}` : typeof v === "number" ? v.toFixed(2) : String(v ?? "").replace(/\s+/g, " ").trim());
  const linea = (celdas: [Celda, number][]): Linea[] => {
    const trozos = celdas.flatMap(([v, i]) => { const texto = enTexto(v); return texto ? [{ texto, x: i * 100, fin: i * 100 + 90 }] : []; });
    return trozos.length ? [{ texto: trozos.map((t) => t.texto).join(" "), trozos }] : [];
  };
  const es = (v: Celda, re: RegExp) => typeof v === "string" && re.test(plano(v));
  const t = filas.findIndex((f) => f.some((v) => es(v, TITULOS.fecha)) && f.some((v) => es(v, TITULOS.monto) && !es(v, TITULOS.fecha)));
  if (t < 0) return filas.flatMap((f) => linea(f.map((v, i) => [v, i])));

  const titulos = filas[t];
  const fecha = titulos.findIndex((v) => es(v, TITULOS.fecha));
  const montos = titulos.flatMap((v, i) => (i !== fecha && es(v, TITULOS.monto) && !es(v, TITULOS.fecha) ? [i] : []));
  const otras = titulos.map((_, i) => i).filter((i) => i !== fecha && !montos.includes(i) && !es(titulos[i], TITULOS.saldo) && !es(titulos[i], TITULOS.fecha));
  const origen = otras.find((i) => es(titulos[i], TITULOS.origen));
  const destino = otras.find((i) => es(titulos[i], TITULOS.destino));
  // Un solo monto no es "columna de cargos": quien decide es el signo o el texto
  const encabezados = montos.length > 1 ? linea(montos.map((i) => [titulos[i], i])) : [];
  return [
    ...filas.slice(0, t).flatMap((f) => linea(f.map((v, i) => [v, i]))),
    ...encabezados,
    ...filas.slice(t + 1).flatMap((f) => {
      const cruda = f[fecha];
      // Fecha guardada como numero de serie de Excel, o texto con hora
      const cuando = typeof cruda === "number" ? new Date(Math.round((cruda - 25569) * 86_400) * 1000) : cruda;
      const importesFila = montos.flatMap((i): [Celda, number][] => {
        const v = f[i];
        const n = typeof v === "number" ? v : Number(String(v ?? "").replace(/S\/\.?|US\$|PEN|[\s,]/gi, "") || NaN);
        return Number.isFinite(n) && n !== 0 ? [[n, i]] : typeof v === "string" && /\d/.test(v) ? [[v, i]] : [];
      });
      if (!cuando || !importesFila.length) return [];
      // De las dos personas interesa la otra: quien envio, si es dinero recibido; si no, quien lo recibio
      const recibido = !otras.some((i) => es(f[i], PAGASTE)) && otras.some((i) => es(f[i], RECIBIDO));
      const sobra = recibido ? destino : origen;
      // Los numeros sueltos (operacion, telefono) no describen nada
      const textos = otras.flatMap((i): [Celda, number][] => (typeof f[i] === "string" && !(i === sobra && (recibido ? origen : destino) !== undefined) && /[A-Za-z]/.test(f[i]) ? [[i === origen || i === destino ? f[i].replace(/\*+$/, "") : f[i], i]] : []));
      return linea([[cuando, 0], ...textos, ...importesFila]);
    }),
  ];
}

export type Consumo = {
  Fecha: string;
  Descripcion: string;
  Monto: number;
  Moneda: "PEN" | "USD";
  /** compra; cargo = interes, comision o seguro; abono = pago o devolucion, no es un gasto */
  tipo: "compra" | "cargo" | "abono";
  cuota: string | null;
  /** Sale de la cuenta pero no es un gasto: va a otra cuenta suya o paga su tarjeta */
  interno?: "propio" | "tarjeta";
  /** Solo si es `interno`: el dinero salio de la cuenta (no: entro) */
  sale?: boolean;
  /** "13:20", si el archivo la trae */
  Hora?: string;
  /** El banco aun no la procesa */
  porProcesar?: boolean;
  /** Con varios estados en el archivo, fecha de cierre del suyo */
  periodo?: string;
};

const ABONO = /\bPAGO (?:DE |CON |EN |POR |RECIBIDO|TARJETA|AUTOMATICO|EFECTUADO)|^PAGO$|SU PAGO|GRACIAS|\bABONO|DEVOLUCION|EXTORNO|REEMBOLSO/;
/** En una cuenta o billetera, "PAGO CON YAPE" o "PAGO DE LUZ" si es un gasto: a favor es solo lo recibido */
const RECIBIDO = /\bTE (?:PAGO|PAGARON|YAPEO|YAPEARON|PLINEO|PLINEARON|ENVIO|ENVIARON|TRANSFIRIO|DEPOSITO)\b|\bRECIBI(?:STE|DO|DA)\b|\bABON(?:O|\b)|\bDEPOSITO|DEVOLUCION|EXTORNO|REEMBOLSO|\bHABERES\b|\bSUELDO\b|\bREMUNERACION/;
/** Yape lo escribe al inicio de lo que usted paga; despues puede venir un mensaje que diga "te pago manana" */
const PAGASTE = /^PAGASTE\b/;
const CARGO = /INTERES|COMISION|DESGRAVAMEN|MEMBRESIA|PENALIDAD|\bPORTES?\b|\bITF\b|\bMORA\b|ENVIO DE ESTADO|^MANT\.? ?CUENTA/;
/** Cargos del resumen, que algunos bancos ponen sin fecha */
const CARGO_SIN_FECHA = /^(?:INTERES(?:ES)?\b|COMISION\b|GASTO MENSUAL POR SEGURO|SEGURO DE DESGRAVAMEN|ENVIO FISICO DE ESTADO|PENALIDAD\b)/;
const OMITIR = /^(?:SALDO|TOTAL|SUBTOTAL|LINEA DE CREDITO|PAGO MINIMO|PAGO TOTAL|PREPAGO CREDITO)\b/;
/** Entre cuentas de la misma persona; Warda es el ahorro separado del BCP */
const ENTRE_CUENTAS = /^TRAN\.? ?CTAS\.? ?PROP|\bCUENTAS? PROPIAS?\b|^WARDA\b/;

/** "PLIN-ANA PERE" cuando la titular es "PEREZ ROJAS ANA": el banco recorta el nombre. */
function esTitular(descripcion: string, titulares: string[][]): boolean {
  const otra = /^(?:PLIN|YAPE|BIM)-(.+)/.exec(descripcion)?.[1].split(" ").filter(Boolean) ?? [];
  return otra.length >= 2 && titulares.some((t) => otra.every((p, i) => (i < otra.length - 1 || p.length < 3 ? t.includes(p) : t.some((x) => x.startsWith(p)))));
}

/**
 * Los bancos repiten en cada cuota la fecha de la compra original. La cuota se resta en el mes en que
 * se cobra: mismo dia, dentro del mes que termina en `fin`. Asi tampoco parece repetida la siguiente.
 */
function fechaDeCuota(fecha: string, fin: Date): string {
  const dia = Number(fecha.slice(8));
  const en = (n: number) => new Date(fin.getFullYear(), fin.getMonth() - n, Math.min(dia, new Date(fin.getFullYear(), fin.getMonth() - n + 1, 0).getDate()));
  const f = en(0) > fin ? en(1) : en(0);
  const cobro = `${claveMes(f)}-${String(f.getDate()).padStart(2, "0")}`;
  return cobro > fecha ? cobro : fecha;
}

const TOTAL_BANCO = /TOTAL FACTURADO|PAGO TOTAL|TOTAL A PAGAR|DEUDA TOTAL|TOTAL DEL (?:MES|PERIODO)|PAGO DEL MES/;
const RESUMEN = /TOTAL|MINIMO|LIMITE|VENCIM|CORTE|CIERRE|PERIODO|PROXIM|LINEA DE|SALDO/;
const CON_COMA = /(?<![\d.,])-?\d{1,3}(?:\.?\d{3})*,\d{2}(?![\d.,])/g;

/** "TIENDA 02/06" o "CUOTA 2 DE 6" -> "2/6" */
export function leerCuota(descripcion: string): string | null {
  const c = /(?<!\d)(\d{1,2}) ?(?:\/|DE) ?(\d{1,2})(?!\d)/.exec(plano(descripcion));
  return c && Number(c[2]) >= 2 && Number(c[1]) >= 1 && Number(c[1]) <= Number(c[2]) ? `${Number(c[1])}/${Number(c[2])}` : null;
}

/** Compara lo leido en soles con el total que declara el banco: null si el archivo no lo dice. */
function comprobar(consumos: Consumo[], textos: string[], saldoAnterior: number): { banco: number; leido: number; coincide: boolean } | null {
  const suma = (abonos: boolean) => consumos.reduce((s, c) => s + (c.Moneda === "PEN" && (c.tipo === "abono") === abonos ? c.Monto : 0), 0);
  const leido = centimos(suma(false));
  // El total puede ser solo lo del periodo o arrastrar el saldo anterior menos los pagos
  const posibles = [leido, centimos(saldoAnterior + leido - suma(true))];
  let declarado = 0;
  for (const [i, t] of textos.entries()) {
    if (!TOTAL_BANCO.test(t)) continue;
    const aqui = importes(t);
    const banco = (aqui.length ? aqui : importes(textos[i + 1] ?? "")).find((v) => posibles.some((p) => Math.abs(p - v) < 0.015));
    if (banco !== undefined && banco > 0) return { banco, leido, coincide: true };
    if (aqui.length && !/US\$|DOLAR|USD/.test(t)) declarado ||= aqui.at(-1)!;
  }
  return declarado > 0 ? { banco: declarado, leido, coincide: false } : null;
}

/** En una cuenta el banco da dos totales, lo que salio y lo que entro: deben coincidir ambos. */
function comprobarCuenta(textos: string[], salidas: number, entradas: number): ReturnType<typeof comprobar> {
  const i = textos.findIndex((t) => /^TOTAL (?:DE )?MOVIMIENTOS?\b/.test(t) && importes(t).length === 2);
  if (i < 0) return null;
  const [cargos, abonos] = importes(textos[i]);
  return { banco: cargos, leido: salidas, coincide: Math.abs(cargos - salidas) < 0.015 && Math.abs(abonos - entradas) < 0.015 };
}

/** "Linea utilizada" al cierre. Solo si linea, utilizada y disponible cuadran entre si. */
function lineaUtilizada(textos: string[]): number | null {
  for (const [i, t] of textos.entries()) {
    const [usada, libre] = [t.search(/\b(?:UTILIZAD|USAD|CONSUMID)[AO]\b/), t.indexOf("DISPONIBLE")];
    if (usada < 0 || libre < 0 || !t.includes("LINEA")) continue;
    for (const fila of textos.slice(i + 1, i + 4)) {
      const v = (fila.match(/-?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{2})?/g) ?? []).map((n) => Number(n.replaceAll(",", "")));
      if (v.length === 3 && v[0] > 0 && Math.abs(v[0] - v[1] - v[2]) < 0.015) return usada < libre ? v[1] : v[2];
    }
  }
  return null;
}

/** Lo que dice un estado de cuenta de la linea: cuanto estaba usado al cerrar (`hasta`) y los pagos que ya desconto */
export type LineaEstado = { hasta: string; utilizada: number; total: number | null; pagos: number[] };

/**
 * Como marca el archivo las compras de una tarjeta de credito. Un PDF pone en negativo los pagos; el Excel de algunos bancos, las compras.
 * "dudoso": los signos no alcanzan para saberlo y se leyo como un PDF; debe confirmarlo la persona.
 */
export type Signos = "normal" | "invertido" | "dudoso" | "todas";
/** Lo que dijo la persona: las compras son las negativas (true), las positivas (false) o todas */
export type ComprasSon = boolean | "todas";
function decidirSignos(filas: { menos: boolean; pago: boolean; Fecha: string }[]): Signos {
  const contar = (pago: boolean, menos: boolean) => filas.filter((f) => f.pago === pago && f.menos === menos).length;
  const [menos, mas] = [contar(false, true), contar(false, false)];
  const [pagosMenos, pagosMas] = [contar(true, true), contar(true, false)];
  // El BCP deja en positivo lo ultimo, aun por procesar, y en negativo lo anterior
  const fechas = (signo: boolean) => filas.filter((f) => !f.pago && f.menos === signo).map((f) => f.Fecha);
  const ultima = fechas(true).sort().at(-1) ?? "";
  const mezcladas = fechas(false).filter((f) => f < ultima).length;
  if (menos && pagosMas && !pagosMenos && menos >= mezcladas) return "invertido";
  if (menos >= 2 && mas && !mezcladas && !pagosMenos) return "dudoso";
  if (!menos || menos < mas) return "normal"; // los pocos negativos son devoluciones
  if (pagosMas && !pagosMenos) return "invertido";
  if (menos >= 2 && menos >= mas * 3) return "invertido";
  return pagosMenos && mas ? "normal" : "dudoso";
}

type Estado = { consumos: Consumo[]; signos: Signos; ultimos4: string | null; total: ReturnType<typeof comprobar>;
  /** Un elemento por cada estado del archivo, del mas reciente al mas antiguo */
  periodos: { hasta: string; total: ReturnType<typeof comprobar>; linea: LineaEstado | null }[];
  /** hay fechas sin anio y el archivo no dice de cuando es; se toma `hoy` como referencia */
  anioSupuesto: boolean };

/**
 * No depende de un banco: busca fechas, columnas e importes. Si nada empieza con una fecha,
 * la busca en cualquier parte de la linea.
 */
export function leerEstado(originales: Linea[], hoy = new Date(), /** Debito o billetera: ahi el signo menos es dinero que sale */ cuenta = false, /** Solo en credito */ alReves?: ComprasSon): Estado {
  // 1.234,56 en todo el archivo: se pasa a 1,234.56
  const conComa = !originales.some((l) => importes(l.texto).length) && originales.some((l) => l.texto.match(CON_COMA));
  const punto = (s: string) => s.replace(CON_COMA, (v) => v.replaceAll(".", "").replace(",", "."));
  const lineas = conComa ? originales.map((l) => ({ texto: punto(l.texto), trozos: l.trozos.map((t) => ({ ...t, texto: punto(t.texto) })) })) : originales;
  const directo = leerTramos(lineas, hoy, cuenta, alReves);
  if (directo.consumos.length) return directo;
  const suelta = /(?<![\d/.-])(?:\d{1,2}[/-]\d{1,2}[/-](?:20)?\d{2}|20\d{2}-\d{2}-\d{2})(?![\d/-])/;
  return leerTramos(lineas.map((l) => {
    const f = suelta.exec(l.texto)?.[0];
    return f && !RESUMEN.test(plano(l.texto)) ? { ...l, texto: `${f} ${l.texto.replace(f, " ")}` } : l;
  }), hoy, cuenta, alReves);
}

const enTexto = (f: Date) => `${claveMes(f)}-${String(f.getDate()).padStart(2, "0")}`;

function leerTramos(lineas: Linea[], hoy: Date, cuenta: boolean, alReves?: ComprasSon): Estado {
  const textos = lineas.map((l) => plano(l.texto));
  // El titular va en el encabezado, antes del primer movimiento
  const inicio = textos.findIndex((t) => fechaInicial(t, hoy));
  const titulares = textos.slice(0, Math.max(0, inicio)).filter((t) => /^[A-Z ]+$/.test(t)).map((t) => t.split(" ")).filter((t) => t.length >= 2);
  const tramos = separarEstados(lineas, hoy);
  if (tramos.length < 2) return leerLineas(lineas, hoy, cuenta, titulares, fechaDelEstado(textos, hoy) ?? tramos[0]?.hasta ?? null, alReves);

  const leidos = tramos.map((t) => ({ ...leerLineas(t.lineas, hoy, cuenta, titulares, t.hasta, alReves), hasta: enTexto(t.hasta) })).sort((a, b) => b.hasta.localeCompare(a.hasta));
  const totales = leidos.flatMap((e) => e.total ?? []);
  const suma = (c: "banco" | "leido") => centimos(totales.reduce((s, t) => s + t[c], 0));
  return {
    consumos: leidos.flatMap((e) => e.consumos.map((c) => ({ ...c, periodo: e.hasta }))),
    ultimos4: leidos.find((e) => e.ultimos4)?.ultimos4 ?? null,
    anioSupuesto: false,
    signos: (["dudoso", "invertido", "todas"] as const).find((s) => leidos.some((e) => e.signos === s)) ?? "normal",
    total: totales.length ? { banco: suma("banco"), leido: suma("leido"), coincide: totales.every((t) => t.coincide) } : null,
    periodos: leidos.flatMap((e) => e.periodos),
  };
}

function leerLineas(lineas: Linea[], hoy: Date, cuenta: boolean, titulares: string[][], corte: Date | null, alReves?: ComprasSon): Estado {
  const referencia = corte ?? hoy;
  let anioSupuesto = false;
  const consumos: Consumo[] = [];
  let ultimos4: string | null = null;
  let columnas: { tipo: Columna; fin: number }[] | null = null;
  let saldoAnterior = 0;
  /** Lo que el banco pasa de saldo a favor a cuotas: no es un gasto, pero entra en su total */
  let traspaso = 0;
  const sinFecha: Consumo[] = [];
  /** Por cada consumo, si vino con signo menos y si lo dice su columna */
  const signos: { menos: boolean; columna: Columna | null }[] = [];
  for (const l of lineas) {
    const texto = plano(l.texto);
    ultimos4 ??= /(?:\*{2,}|X{2,}|•{2,})[ -]*(\d{4})(?!\d)/.exec(texto)?.[1] ?? null;
    columnas = encabezado(l) ?? columnas;

    const primera = fechaInicial(texto, referencia);
    if (!primera) {
      const [valor] = importes(texto);
      if (/^(?:SALDO|DEUDA) (?:DEL MES )?ANTERIOR\b/.test(texto) && valor) saldoAnterior = valor;
      if (corte && valor > 0 && CARGO_SIN_FECHA.test(texto) && !/%/.test(texto)) {
        const Descripcion = texto.replace(IMPORTE, " ").replace(/\s+/g, " ").trim().slice(0, 255);
        // Puede traer uno en soles y otro en dolares: lo dice la columna
        const cargos = l.trozos.flatMap((t) => { const v = importes(t.texto); return v.length === 1 && v[0] > 0 ? [{ v: v[0], dolares: !!columnas && columnaDe(columnas, t.fin) === "dolares" }] : []; });
        if (!cargos.length && importes(texto).length === 1) cargos.push({ v: valor, dolares: false });
        for (const { v, dolares } of cargos) sinFecha.push({ Fecha: enTexto(corte), Descripcion, Monto: v, Moneda: dolares ? "USD" : "PEN", tipo: "cargo", cuota: null });
      }
      continue;
    }
    const segunda = fechaInicial(primera.resto, referencia);
    const Fecha = segunda && segunda.fecha < primera.fecha ? segunda.fecha : primera.fecha; // la del consumo, no la de proceso
    const escrita = /^\d{1,2}:\d{2}(?::\d{2})?(?: ?[AP]\.? ?M\b\.?)? /.exec((segunda ?? primera).resto)?.[0] ?? "";
    const resto = (segunda ?? primera).resto.slice(escrita.length);
    const Hora = leerHora(escrita);

    let monto = 0;
    let columna: Columna | null = null;
    if (columnas) {
      for (const t of l.trozos) {
        const [v] = importes(t.texto);
        if (!v || importes(t.texto).length > 1) continue;
        const cerca = columnaDe(columnas, t.fin);
        if (cerca === "saldo") continue;
        monto = v;
        columna = cerca;
      }
    }
    if (!monto) monto = importes(resto).filter((v) => v !== 0).at(-1) ?? 0;
    if (!monto) continue;

    const dolares = columna === "dolares" || (columna !== "soles" && /US\$|\bUSD\b/.test(resto));
    // 50.00 CR, (50.00), - 50.00 o + 50.00: dinero a favor
    const aFavor = /\.\d{2} ?CR\b|\((?:S\/\.? ?|US\$ ?)?[\d,]+\.\d{2}\)|(?:^| )[-+] ?(?:S\/\.? ?|US\$ ?)?[\d,]+\.\d{2}(?!\d)/.test(resto);
    const Descripcion = resto.replace(/(\.\d{2}) ?CR\b/g, "$1").replace(IMPORTE, " ").replace(/(?:US\$|S\/\.?|\bUSD\b|\bPEN\b)/g, " ").replace(/\d+(?:\.\d+)? ?%/g, " ").replace(/\s+/g, " ")
      .replace(/\( *\)/g, " ").replace(/^[\s\-.*]+|[\s\-+*]+$/g, "").replace(/ PE CONSUMO$| (?:CONSUMO|CARGO)$/, "").slice(0, 255);
    if (/^SALDO A FAVOR\b/.test(Descripcion) && columna !== "dolares") traspaso += monto;
    if (!Descripcion || OMITIR.test(Descripcion)) continue;
    if (!corte && !(segunda ?? primera).conAnio) anioSupuesto = true;
    signos.push({ menos: monto < 0 || /(?:^| )- ?(?:S\/\.? ?|US\$ ?)?[\d,]+\.\d{2}(?!\d)|\((?:S\/\.? ?|US\$ ?)?[\d,]+\.\d{2}\)/.test(resto), columna });
    consumos.push({
      Fecha,
      Descripcion,
      Monto: centimos(Math.abs(monto)),
      Moneda: dolares ? "USD" : "PEN",
      tipo: monto < 0 || aFavor || columna === "abono" || ABONO.test(Descripcion) || (!cuenta && esPagoTarjeta(Descripcion)) ? "abono" : CARGO.test(Descripcion) ? "cargo" : "compra",
      cuota: leerCuota(Descripcion),
      ...(Hora && Hora !== "00:00" ? { Hora } : {}), // a las 0:00 el banco solo puso el dia
    });
  }
  let orden: Signos = "normal";
  if (!cuenta) {
    const esAbono = (c: Consumo) => ABONO.test(c.Descripcion) || esPagoTarjeta(c.Descripcion);
    const porSigno = consumos.flatMap((c, i) => (signos[i].columna === "cargo" || signos[i].columna === "abono" ? [] : [{ c, menos: signos[i].menos, pago: esAbono(c), Fecha: c.Fecha }]));
    orden = alReves === undefined ? decidirSignos(porSigno) : alReves === "todas" ? "todas" : alReves ? "invertido" : "normal";
    // Un pago sigue siendo un pago, venga con el signo que venga
    if (orden === "invertido" || orden === "todas") {
      const compras = porSigno.filter((f) => f.menos && !f.pago);
      const ultima = compras.reduce((m, f) => (f.Fecha > m ? f.Fecha : m), "");
      for (const { c, menos, pago } of porSigno) {
        if (pago) continue;
        // En positivo y mas reciente que todo lo procesado: aun no la procesa el banco. Si repite una compra, es su devolucion
        const reciente = !menos && c.Fecha >= ultima && !compras.some((f) => f.c.Monto === c.Monto && comercio(f.c.Descripcion) === comercio(c.Descripcion));
        if (!menos && orden === "invertido" && (alReves !== undefined || !reciente)) c.tipo = "abono";
        else {
          c.tipo = CARGO.test(c.Descripcion) ? "cargo" : "compra";
          if (!menos && reciente) c.porProcesar = true;
        }
      }
    }
  }
  let totalCuenta: ReturnType<typeof comprobar> = null;
  if (cuenta) {
    let [salidas, entradas] = [0, 0];
    const conSigno = signos.some((s) => s.menos);
    consumos.forEach((c, i) => {
      const { menos, columna } = signos[i];
      const sale = columna === "cargo" || (columna !== "abono" && (conSigno ? menos : PAGASTE.test(c.Descripcion) || !RECIBIDO.test(c.Descripcion)));
      if (sale) salidas += c.Monto;
      else entradas += c.Monto;
      if (ENTRE_CUENTAS.test(c.Descripcion) || esTitular(c.Descripcion, titulares)) c.interno = "propio";
      else if (sale && esPagoTarjeta(c.Descripcion)) c.interno = "tarjeta";
      if (c.interno && sale) c.sale = true;
      c.tipo = !sale || c.interno ? "abono" : CARGO.test(c.Descripcion) ? "cargo" : "compra";
      // Basta a quien se pago; un "1/2" en el mensaje no es una cuota
      if (PAGASTE.test(c.Descripcion)) Object.assign(c, { Descripcion: c.Descripcion.replace(/^PAGASTE (?=\S)/, ""), cuota: null });
    });
    totalCuenta = comprobarCuenta(lineas.map((l) => plano(l.texto)), centimos(salidas), centimos(entradas));
  }
  for (const c of sinFecha) if (!consumos.some((x) => x.tipo === "cargo" && x.Monto === c.Monto && x.Moneda === c.Moneda)) consumos.push(c);
  // "Cuota del mes" es la suma de las cuotas que se detallan aparte: contarla tambien las duplicaria
  const cuotas = centimos(consumos.reduce((s, c) => s + (c.cuota && c.tipo !== "abono" ? c.Monto : 0), 0));
  const suma = consumos.findIndex((c) => /^CUOTA DEL MES\b/.test(c.Descripcion) && c.Monto === cuotas);
  if (suma >= 0) consumos.splice(suma, 1);
  const ultima = consumos.reduce((m, c) => (c.Fecha > m ? c.Fecha : m), "");
  const fin = corte ?? (anioSupuesto || !ultima ? hoy : new Date(`${ultima}T00:00:00`));
  const total = totalCuenta ?? comprobar(consumos, lineas.map((l) => plano(l.texto)), saldoAnterior + traspaso);
  const utilizada = lineaUtilizada(lineas.map((l) => plano(l.texto)));
  const hasta = enTexto(corte ?? fin);
  const linea = utilizada == null || !corte ? null : { hasta, utilizada, total: total?.banco ?? null, pagos: consumos.filter((c) => c.tipo === "abono" && c.Moneda === "PEN" && /\bPAGO\b/.test(c.Descripcion)).map((c) => c.Monto) };
  return {
    consumos: consumos.map((c) => (c.cuota && c.tipo !== "abono" ? { ...c, Fecha: fechaDeCuota(c.Fecha, fin) } : c)),
    ultimos4, anioSupuesto, signos: orden, total, periodos: [{ hasta, total, linea }],
  };
}

/* Palabras habituales en los comercios -> nombre de la categoria (database/schema.sql) */
export const PISTAS: [RegExp, string][] = [
  [/METROPOLITANO|LINEA 1\b|TREN ELECTRICO/, "TRANSPORTE"], // antes que el supermercado Metro
  [/PLAZA ?VEA|WONG|\bMETRO\b|TOTTUS|VIVANDA|MAKRO|TAMBO|OXXO|\bMASS\b|MARKET|LISTO!?|REPSHOP|BODEGA|RESTAUR|POLLER|CHIFA|CEVICH|CAFE|STARBUCKS|KFC|BEMBOS|MCDONALD|PIZZA|BURGER|RAPPI|PEDIDOSYA|PANADER|PASTELER|HELADER|JUGUER|SANGUCH|CEVICHE|POPEYES|SUBWAY|DOMINO|PAPA JOHN|TANTA|NORKYS|ROKYS|DUNKIN|JUAN VALDEZ|TOSTAO/, "ALIMENTACION"],
  [/UBER|CABIFY|DIDI|INDRIVE|TAXI|REPSOL|PRIMAX|PETROPERU|PECSA|GRIFO|PEAJE|ESTACIONAMIENTO|PARKING|LATAM|SKY AIR|JETSMART|CRUZ DEL SUR|\bOLTURSA|CIVA\b|TERPEL|COPETROL|RUTAS DE LIMA|LAMSAC|YANGO/, "TRANSPORTE"],
  [/ALQUILER|MANTENIMIENTO EDIF|SODIMAC|PROMART|CASAIDEAS/, "VIVIENDA"],
  [/^(?:BITE|MOVI|CLAR|ENTE)\d{6}|CLARO|MOVISTAR|ENTEL|BITEL|\bWIN\b|SEDAPAL|\bLUZ\b|ENEL|PLUZ|CALIDDA|LUZ DEL SUR|SEDAPAR|\bAWS\b|GOOGLE ONE|ICLOUD|APPLE\.COM/, "SERVICIOS"],
  [/INKAFARMA|MIFARMA|FARMACIA|HOGAR Y SALUD|OPTICA|BODYTECH|BOTICA|CLINICA|HOSPITAL|DENTAL|LABORATORIO|SMART ?FIT|\bGYM\b/, "SALUD"],
  [/UNIVERSIDAD|\bUCV\b|INSTITUTO|COLEGIO|UDEMY|COURSERA|PLATZI|LIBRERIA|TAI LOY|\bCRISOL\b|ICPNA|BRITANICO|DUOLINGO/, "EDUCACION"],
  [/NETFLIX|SPOTIFY|DISNEY|\bHBO\b|\bMAX\b|YOUTUBE|STEAM|PLAYSTATION|XBOX|NINTENDO|CINEPLANET|CINEMARK|CINEPOLIS|TELETICKET|CRUNCHYROLL|PRIME VIDEO|PARAMOUNT|TWITCH|EPIC GAMES|JOINNUS/, "OCIO"],
];

/** Nombre del comercio sin numeros de local ni de operacion */
export const comercio = (descripcion: string) => plano(descripcion).replace(/[^A-Z ]+/g, " ").replace(/\s+/g, " ").trim();

type Historial = { Descripcion?: string | null; Fecha: string; categoria?: { Nombre: string; Tipo: string } | null }[];
/** "Pago YAPE a 191027": solo el numero dice a quien, asi que uno no sirve de ejemplo para los demas */
export const claveComercio = (s: string) => (/^PAGO YAPE (?:A|DE)$/.test(comercio(s)) ? plano(s) : comercio(s));

/** Ultima categoria de cada comercio. Se arma una vez por historial: un anio importado compara miles de movimientos. */
const USADAS = new WeakMap<Historial, Map<string, { Fecha: string; Nombre: string }>>();
function usadas(historial: Historial) {
  let mapa = USADAS.get(historial);
  if (!mapa) {
    USADAS.set(historial, (mapa = new Map()));
    for (const m of historial) {
      if (m.categoria?.Tipo !== "G") continue;
      const clave = claveComercio(m.Descripcion ?? "");
      if (!(mapa.get(clave)?.Fecha! >= m.Fecha)) mapa.set(clave, { Fecha: m.Fecha, Nombre: m.categoria.Nombre });
    }
  }
  return mapa;
}

/**
 * Categoria de gasto sugerida: primero la que el usuario ya le puso a ese comercio (la mas reciente),
 * luego por palabras conocidas y, si no, "Otros gastos".
 */
export function sugerirCategoria<C extends { Nombre: string; Tipo: string }>(
  descripcion: string,
  categorias: C[],
  historial: Historial = [],
): C | undefined {
  const gastos = categorias.filter((c) => c.Tipo === "G");
  const buscar = (nombre: string) => gastos.find((c) => plano(c.Nombre) === nombre);
  const nombre = claveComercio(descripcion);
  const usada = nombre.length < 3 ? undefined : usadas(historial).get(nombre)?.Nombre;
  const pista = PISTAS.find(([re]) => re.test(plano(descripcion)));
  return (usada ? buscar(plano(usada)) : undefined) ?? (pista && buscar(pista[1])) ?? buscar("OTROS GASTOS");
}

type Registrado = { Monto: number; Fecha: string; Descripcion?: string | null; categoria?: { Tipo: string } | null };

const enDias = (f: string) => Date.parse(f.slice(0, 10)) / 86_400_000;

/** Texto que solo escribe el banco: ese movimiento vino de otro estado, con su fecha exacta */
const DEL_BANCO = /^PAGO YAPE (?:A|DE) \d|^(?:ABON )?PLIN-|^BIM-|^Y[QC]-/;

/** Ya importado de otro mes: el Yape de S/ 1.00 del dia 31 no es el del dia 2. */
function deOtroEstado(consumos: Consumo[]): (c: Consumo, m: Registrado) => boolean {
  const fechas = consumos.map((c) => c.Fecha).sort();
  const [desde, hasta] = [fechas[0], fechas.at(-1)!];
  return (c, m) => {
    const d = plano(m.Descripcion ?? "");
    const dia = m.Fecha.slice(0, 10);
    return DEL_BANCO.test(d) || (!!d && d === plano(c.Descripcion) && (dia < desde || dia > hasta));
  };
}

/** Dice si ese movimiento se pago con otro medio y no puede ser el consumo de esa posicion */
type DeOtroMedio<M> = (i: number, m: M) => boolean;

/**
 * Pagado con otra tarjeta o billetera: el Yape de S/ 2.00 del dia 26 no es la compra de S/ 2.00 con la tarjeta del 27.
 * Una billetera y la cuenta de la que sale su dinero cuentan como el mismo medio. Entre dos tarjetas, si nombran el
 * mismo comercio puede ser la misma compra anotada en la que no era.
 */
export function conOtroMedio(descripcion: string, tarjetaId: number, m: { TarjetaId?: number | null; Descripcion?: string | null }, tarjetas: { Id: number; Tipo: string; VinculadaId?: number | null }[]): boolean {
  if (!m.TarjetaId || m.TarjetaId === tarjetaId) return false;
  const [esta, otra] = [tarjetaId, m.TarjetaId].map((id) => tarjetas.find((t) => t.Id === id));
  if (!esta || !otra || esta.VinculadaId === otra.Id || otra.VinculadaId === esta.Id) return false;
  if (esta.Tipo === "B" || otra.Tipo === "B") return true;
  const suyas = palabras(m.Descripcion);
  return suyas.length > 0 && !palabras(descripcion).some((p) => suyas.includes(p));
}

/** Movimiento que corresponde a cada consumo: mismo monto y hasta 3 dias de diferencia; primero los de la misma fecha. */
function emparejar<M extends Registrado>(consumos: Consumo[], movimientos: M[], otroMedio: DeOtroMedio<M> = () => false): { pares: Map<number, M>; libres: M[] } {
  const libres = movimientos.filter((m) => m.categoria?.Tipo === "G" && m.Monto > 0);
  const pares = new Map<number, M>();
  const ajeno = deOtroEstado(consumos);
  // Dos textos del banco distintos son dos movimientos, aunque sean del mismo dia y monto
  const otroYape = (c: Consumo, m: M) => { const [a, b] = [plano(c.Descripcion), plano(m.Descripcion ?? "")]; return a !== b && DEL_BANCO.test(a) && DEL_BANCO.test(b); };
  const clave = (m: Consumo | M) => `${m.Fecha.slice(0, 10)}|${centimos(m.Monto)}|${plano(m.Descripcion ?? "")}`;
  const exactos = new Map<string, M[]>();
  for (const m of libres) if (m.Descripcion) exactos.set(clave(m), [...(exactos.get(clave(m)) ?? []), m]);
  // Primero el mismo texto: con varios Yapes de S/ 1.00 en un dia, el nuevo es el que no estaba
  consumos.forEach((c, i) => {
    const m = c.tipo === "abono" || c.Moneda !== "PEN" ? undefined : exactos.get(clave(c))?.find((x) => libres.includes(x) && !otroMedio(i, x));
    if (m) { pares.set(i, m); libres.splice(libres.indexOf(m), 1); }
  });
  for (const dias of [0, 3]) {
    consumos.forEach((c, i) => {
      if (c.tipo === "abono" || c.Moneda !== "PEN" || pares.has(i)) return;
      const j = libres.findIndex((m) => Math.abs(m.Monto - c.Monto) < 0.005 && Math.abs(enDias(m.Fecha) - enDias(c.Fecha)) <= dias && !(dias && ajeno(c, m)) && !otroYape(c, m) && !otroMedio(i, m));
      if (j < 0) return;
      pares.set(i, libres.splice(j, 1)[0]); // cada movimiento explica un solo consumo
    });
  }
  // La compra completa que el estado de cuenta ya cobra por cuotas
  consumos.forEach((c, i) => {
    if (c.tipo !== "compra" || c.cuota || c.Moneda !== "PEN" || pares.has(i)) return;
    const m = cuotaDeCompra(c, libres.filter((x) => !otroMedio(i, x)));
    if (m) pares.set(i, libres.splice(libres.indexOf(m), 1)[0]);
  });
  return { pares, libres };
}

/** Con que movimiento ya registrado coincide cada consumo. */
export const coincidencias = <M extends Registrado>(consumos: Consumo[], movimientos: M[], otroMedio?: DeOtroMedio<M>): Map<number, M> => emparejar(consumos, movimientos, otroMedio).pares;

/**
 * Una compra que ya esta por sus cuotas: el correo trae el total y el estado de cuenta "TIENDA 02/06".
 * Mismo comercio, cuotas que suman ese total (con intereses, algo mas) y en los meses que le tocan.
 */
export function cuotaDeCompra<M extends Registrado>(compra: { Fecha: string; Monto: number; Descripcion: string }, movimientos: M[]): M | undefined {
  const palabras = (d: string) => comercio(d).split(" ").filter((p) => p.length >= 4 && !COMUNES.has(p));
  const suyas = palabras(compra.Descripcion);
  return movimientos.find((m) => {
    const cuota = m.categoria?.Tipo === "G" && m.Monto > 0 ? leerCuota(m.Descripcion ?? "") : null;
    if (!cuota) return false;
    const [n, de] = cuota.split("/").map(Number);
    const [suma, dias] = [m.Monto * de, enDias(m.Fecha) - enDias(compra.Fecha)];
    return suma >= compra.Monto * 0.98 && suma <= compra.Monto * 2 && dias >= -3 && dias <= (n + 1) * 31 && palabras(m.Descripcion ?? "").some((p) => suyas.some((s) => s === p || (Math.min(s.length, p.length) >= 8 && (s.startsWith(p) || p.startsWith(s))))); // el estado recorta los nombres largos
  });
}

/**
 * Dinero recibido que ya esta registrado, como ingreso o como devolucion. Primero el mismo texto y dia, luego el
 * mismo dia y al final hasta 3 dias. Dos personas distintas en Yape son dos movimientos.
 */
export function recibidosRegistrados<M extends Registrado>(consumos: Consumo[], movimientos: M[]): Map<number, M> {
  const libres = movimientos.filter(entra);
  const pares = new Map<number, M>();
  for (const paso of ["texto", 0, 3] as const) {
    consumos.forEach((c, i) => {
      if (c.tipo !== "abono" || c.interno || c.Moneda !== "PEN" || pares.has(i) || esPagoTarjeta(c.Descripcion)) return;
      const texto = plano(c.Descripcion);
      const j = libres.findIndex((m) => {
        if (Math.abs(Math.abs(m.Monto) - c.Monto) >= 0.005) return false;
        const suyo = plano(m.Descripcion ?? "");
        const lejos = Math.abs(enDias(m.Fecha) - enDias(c.Fecha));
        if (paso === "texto") return !lejos && suyo === texto;
        return lejos <= paso && !(/^TE PAGO\b/.test(suyo) && /^TE PAGO\b/.test(texto));
      });
      if (j >= 0) pares.set(i, libres.splice(j, 1)[0]);
    });
  }
  return pares;
}

/**
 * Movimientos que entraron al importar este mismo archivo: tienen el texto del banco, su fecha y su monto exactos.
 * Lo anotado a mano no entra aunque coincida. En dolares el monto en soles lo puso el usuario: basta el texto y la fecha.
 */
export function importadosDe<M extends Registrado>(consumos: Consumo[], movimientos: M[]): M[] {
  const clave = (fecha: string, texto: string) => `${fecha.slice(0, 10)}|${plano(texto)}`;
  const libres = new Map<string, M[]>();
  for (const m of movimientos) {
    if (!m.Descripcion) continue;
    const k = clave(m.Fecha, m.Descripcion);
    libres.set(k, [...(libres.get(k) ?? []), m]);
  }
  return consumos.flatMap((c) => {
    const lista = libres.get(clave(c.Fecha, c.Descripcion));
    // Lo recibido pudo guardarse como ingreso o devolucion; un consumo, solo como gasto
    const i = lista?.findIndex((m) => (c.tipo === "abono" || (m.categoria?.Tipo === "G" && m.Monto > 0)) && (c.Moneda !== "PEN" || Math.abs(Math.abs(m.Monto) - c.Monto) < 0.005)) ?? -1;
    return i < 0 ? [] : lista!.splice(i, 1);
  });
}

type Billetera = { Id: number; Banco: string; Tipo: string; VinculadaId?: number | null; Fondos?: number | null };

/**
 * Billetera que nombra un consumo del estado de una tarjeta o cuenta ("YAPE JUAN PEREZ").
 * - gasto: el dinero sale de esta cuenta, asi que es un gasto hecho con la billetera
 * - recarga: la billetera lleva su propio saldo; pasar dinero a ella no es un gasto
 */
export function billeteraDelConsumo<B extends Billetera>(descripcion: string, tarjetas: B[], tarjetaId: number): { billetera: B; uso: "gasto" | "recarga" } | null {
  const texto = plano(descripcion).replace(/^Y[QC]-/, "YAPE "); // asi marca el BCP lo pagado con QR o tarjeta de Yape
  const nombradas = tarjetas.filter((t) => {
    const nombre = plano(t.Banco).replace(/[^A-Z0-9 ]/g, "");
    // Los nombres cortos (BIM, SIP) solo como palabra completa
    return t.Tipo === "B" && nombre.length >= 3 && new RegExp(`\\b${nombre}${nombre.length > 3 ? "" : "\\b"}`).test(texto);
  });
  const propia = nombradas.find((b) => b.VinculadaId === tarjetaId);
  if (propia) return { billetera: propia, uso: "gasto" };
  const suelta = nombradas.find((b) => !b.VinculadaId);
  return suelta ? { billetera: suelta, uso: suelta.Fondos == null ? "gasto" : "recarga" } : null;
}

/** Indices de los consumos que parecen ya registrados. */
export const yaRegistrados = (consumos: Consumo[], movimientos: Registrado[]): Set<number> => new Set(emparejar(consumos, movimientos).pares.keys());

const COMUNES = new Set(["LIMA", "PERU", "TIENDA", "TIENDAS", "MARKET", "MINIMARKET", "CONSUMO", "COMPRA", "PAGO", "CUOTA", "CARGO", "JUAN", "YAPE", "PLIN", "ABON", "BANCA", "MOVIL", "INTERNET", "TARJETA", "CREDITO"]);
const palabras = (s?: string | null) => comercio(s ?? "").split(" ").filter((p) => p.length >= 4 && !COMUNES.has(p));

/**
 * Movimientos mal registrados segun el banco. Mismo comercio y:
 * - monto distinto, con hasta 3 dias de diferencia
 * - mismo monto, con la fecha corrida de 4 a 10 dias
 * - mismo monto y fecha, pero con otra tarjeta o ninguna
 * Son propuestas: la persona decide si se corrigen.
 */
export function porCorregir<M extends Registrado & { TarjetaId?: number | null; Descripcion?: string | null }>(consumos: Consumo[], movimientos: M[], tarjetaId: number, otroMedio?: DeOtroMedio<M>): Map<number, M> {
  const { pares, libres } = emparejar(consumos, movimientos, otroMedio);
  const fechas = consumos.map((c) => c.Fecha).sort();
  const fuera = (m: M) => m.Fecha.slice(0, 10) < fechas[0] || m.Fecha.slice(0, 10) > fechas.at(-1)!;
  const mismo = (c: Consumo, m: M) => {
    const suyas = palabras(m.Descripcion);
    return palabras(c.Descripcion).some((p) => suyas.includes(p));
  };
  const res = new Map<number, M>();
  for (const [i, m] of pares) if (!esPagoTarjeta(consumos[i].Descripcion) && m.TarjetaId !== tarjetaId && mismo(consumos[i], m)) res.set(i, m);
  const sueltos = libres.filter((m) => (m.TarjetaId ?? tarjetaId) === tarjetaId && !esPagoTarjeta(m.Descripcion));
  const ajeno = deOtroEstado(consumos);
  consumos.forEach((c, i) => {
    if (c.tipo === "abono" || c.Moneda !== "PEN" || pares.has(i) || esPagoTarjeta(c.Descripcion)) return; // un pago nunca corrige una compra
    const lejos = (m: M) => Math.abs(enDias(m.Fecha) - enDias(c.Fecha));
    // Con otro monto y fuera de estas fechas es una compra del estado anterior o del siguiente
    const igual = (m: M) => Math.abs(m.Monto - c.Monto) < 0.005;
    const [elegido] = sueltos.filter((m) => lejos(m) <= (igual(m) ? 10 : 3) && (igual(m) || !fuera(m)) && mismo(c, m) && !ajeno(c, m)).sort((a, b) => lejos(a) - lejos(b));
    if (!elegido) return;
    sueltos.splice(sueltos.indexOf(elegido), 1);
    res.set(i, elegido);
  });
  return res;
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
  [/(?:TOTAL )?NETO(?: (?:A |POR )?(?:PAGAR|RECIBIR|DEPOSITAR|COBRAR|PAGADO))?|TOTAL A (?:PAGAR|RECIBIR|DEPOSITAR)|(?:MONTO|IMPORTE|TOTAL) (?:A )?DEPOSITA(?:R|DO)/, "neto"],
];

/* Titulos de seccion, sin importes: dicen a quien corresponde lo que sigue */
const SECCIONES: [RegExp, "ingresos" | "descuentos" | "empresa"][] = [
  [/^(?:\d+[ .-]*)?(?:INGRESOS|REMUNERACIONES|HABERES)$/, "ingresos"],
  [/^(?:\d+[ .-]*)?(?:DESCUENTOS|DEDUCCIONES|RETENCIONES|APORTES? DEL TRABAJADOR)$/, "descuentos"],
  [/^(?:\d+[ .-]*)?APORTES? (?:DEL? )?(?:EMPLEADOR|EMPRESA)$/, "empresa"],
];

/** M: sueldo del mes, G: gratificacion, C: CTS */
export type TipoBoleta = "M" | "G" | "C";
export type BoletaLeida = { Tipo: TipoBoleta; Mes: string | null; Ingresos: number | null; Descuentos: Descuento[]; Neto: number | null };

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
  const leidos = total.ingresos ?? (total.neto !== undefined ? centimos(total.neto + (total.descuentos ?? suma)) : null);
  const { tipo: Tipo, monto } = tipoBoleta(lineas, leidos);
  // En la CTS, el total de remuneraciones es la base del calculo, no lo depositado
  const Ingresos = Tipo !== "C" ? leidos : total.neto !== undefined ? centimos(total.neto + suma) : monto || leidos;
  return { Tipo, Mes: Tipo === "M" ? mesBoleta(lineas, hoy) : mesExtra(lineas, Tipo, hoy), Ingresos, Descuentos, Neto: total.neto ?? null };
}
