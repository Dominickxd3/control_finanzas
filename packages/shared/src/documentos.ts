/* Lectura de estados de cuenta y boletas a partir del texto de un PDF.
   Son propuestas: la persona siempre revisa y confirma antes de guardar. */
import { leerHora } from "./formato.js";
import { entra, claveMes, esPagoTarjeta, type Descuento } from "./neto.js";

/** Una linea del PDF; los trozos conservan su posicion para distinguir columnas. */
export type Linea = { texto: string; trozos: { texto: string; x: number; fin: number }[]; /** Saldo tras el movimiento, si es una fila de Excel con esa columna */ saldo?: number };

export const plano = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toUpperCase().replace(/\s+/g, " ").trim();
const centimos = (v: number) => Math.round(v * 100) / 100;

/** Tambien ".96": el BCP omite el cero */
export const IMPORTE = /(?<![\d.,])-?(?:\d{1,3}(?:,\d{3})+|\d+|(?<=^|[\s-]))\.\d{2}(?![\d%])(?!\s*%)-?/g;
const aNumero = (s: string) => Number(s.replace(/[,-]/g, "")) * (s.includes("-") ? -1 : 1);
export const importes = (s: string) => [...s.matchAll(IMPORTE)].map((m) => aNumero(m[0]));

const MESES = ["ENE", "FEB", "MAR", "ABR", "MAY", "JUN", "JUL", "AGO", "SET", "OCT", "NOV", "DIC"];
export const MES = "JAN|APR|AUG|DEC|ENE(?:RO)?|FEB(?:RERO)?|MAR(?:ZO)?|ABR(?:IL)?|MAY(?:O)?|JUN(?:IO)?|JUL(?:IO)?|AGO(?:STO)?|SET(?:IEMBRE)?|SEP(?:TIEMBRE)?|OCT(?:UBRE)?|NOV(?:IEMBRE)?|DIC(?:IEMBRE)?";
const EN_INGLES: Record<string, string> = { JAN: "ENE", APR: "ABR", AUG: "AGO", DEC: "DIC", SEP: "SET" };
export const numeroMes = (s: string) => MESES.indexOf(EN_INGLES[s.slice(0, 3)] ?? s.slice(0, 3)) + 1;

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
const PAGO = /(?:DIA|FECHA) (?:MAXIM[OA] |LIMITE )?DE PAGO|FECHA (?:LIMITE )?DE PAGO|VENCIMIENTO/;

const fechasCompletas = (s = "") =>
  [...s.matchAll(FECHA_COMPLETA)].flatMap((m) => {
    const mes = m[4] ? numeroMes(m[4]) : Number(m[2]);
    const anio = Number((m[3] ?? m[5] ?? m[6]).padStart(4, "20"));
    const f = new Date(anio, mes - 1, Number(m[1]));
    return f.getMonth() === mes - 1 ? [f.getTime()] : [];
  });

/** Fecha de corte (`CORTE`) o de pago (`PAGO`) escrita con anio: ubica en su anio los consumos que no lo traen. */
function fechaDelEstado(lineas: string[], hoy: Date, re: RegExp): Date | null {
  const fechas = fechasCompletas;
  for (const [i, l] of lineas.entries()) {
    if (!re.test(l) || /PROXIM|MEMBRESIA/.test(l) || fechaInicial(l, hoy)) continue;
    // "Facturacion: 20/11 Ultimo dia de pago: 15/12" en la misma linea: cada fecha sigue a su titulo
    const [corte, pago] = [l.search(CORTE), l.search(PAGO)];
    const suya = re === CORTE && pago > corte ? fechas(l.slice(corte, pago)) : re === CORTE && pago >= 0 ? fechas(l.slice(corte)) : [];
    const aqui = suya.length ? suya : fechas(l);
    // en cuadro, la fecha va debajo; el BCP deja una linea entre el titulo y las fechas
    const debajo = fechas(lineas[i + 1]);
    const halladas = aqui.length ? aqui : debajo.length || re === PAGO ? debajo : fechas(lineas[i + 2]);
    if (halladas.length) return new Date(Math.min(Math.max(...halladas), hoy.getTime()));
  }
  return null;
}

/** Dia en que se imprimio, suelto en su linea: basta para saber el anio */
function fechaImpresa(lineas: string[], hoy: Date): Date | null {
  const dias = lineas.flatMap((l) => (/^(?:FECHA(?: DE (?:EMISION|IMPRESION|CONSULTA|GENERACION))?[ :]*|EMITIDO (?:EL )?|IMPRESO (?:EL )?)?\d{1,2}[/.-]\d{1,2}[/.-](?:20)?\d{2}(?: \d{1,2}:\d{2}.*)?$/.test(l) ? fechasCompletas(l) : [])).filter((f) => f <= hoy.getTime());
  return dias.length ? new Date(Math.max(...dias)) : null;
}

/** "01/06/25 AL 30/06/25": periodo de un estado, en milisegundos */
function rango(texto: string, hoy: Date): { desde: number; hasta: number } | null {
  const solo = /^\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4} ?(?:AL?|HASTA(?: EL)?|-) ?\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}$/.test(texto);
  if (/PROXIM|MEMBRESIA/.test(texto) || importes(texto).length || (!solo && fechaInicial(texto, hoy))) return null;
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

/** importe: una sola columna, el signo dice si entra o sale; otra: cifras que no son el monto (capital, interes, compra original) */
type Columna = "soles" | "dolares" | "cargo" | "abono" | "saldo" | "importe" | "itf" | "otra";
const DOLARES = /DOLARES|US\$|USD/;
/* Primero que es y despues en que moneda: "Saldo S/" es el saldo, no un monto en soles */
const COLUMNAS: [RegExp, Columna][] = [
  [/SALDO/, "saldo"],
  [/^(?:CARGOS?|DEBE) ?[/-] ?(?:ABONOS?|HABER)/, "importe"],
  [/CARGO|DEBE|RETIRO/, "cargo"],
  [/ABONO|HABER|DEPOSITO/, "abono"],
  [/^I\.?T\.?F\.?$/, "itf"],
  [/^(?:CAPITAL|INTERES(?:ES)?|AMORTIZACION|(?:MONTO|IMPORTE|VALOR) (?:ORIGINAL|(?:DE (?:LA )?)?(?:COMPRA|CONSUMO|TOTAL)))(?: (?:S\/|US\$).*)?$/, "otra"],
  [DOLARES, "dolares"],
  [/SOLES|S\//, "soles"],
  [/^(?:(?:VALOR|MONTO|IMPORTE)(?: (?:DE )?(?:LA )?CUOTA)?|CUOTA (?:DEL MES|MENSUAL)|TOTAL)$/, "importe"],
];
type Titulo = { tipo: Columna; fin: number; dolares: boolean };
/* Columnas que no describen el movimiento: su tipo, el lugar, la oficina o el numero de operacion */
const SOBRANTE = /^(?:TIPO|LUGAR|CAN(?:AL)?\b|OFICINA|(?:N[°ºRO.]*|NUMERO|COD[A-Z.]*) ?(?:DE )?(?:OPER|MOV|DOC|REF)|T\.?E\.?A|TASA)/;

/** Encabezado con dos o mas columnas de importes, sin cifras. */
function encabezado(l: Linea): { columnas: Titulo[]; sobran: Linea["trozos"] } | null {
  if (importes(l.texto).length) return null;
  const halladas = l.trozos.flatMap((t) => {
    const titulo = plano(t.texto);
    const c = COLUMNAS.find(([re]) => re.test(titulo));
    return c ? [{ tipo: c[1], fin: t.fin, dolares: DOLARES.test(titulo) }] : [];
  });
  if (!halladas.some((h) => h.tipo !== "otra" && h.tipo !== "itf") || new Set(halladas.map((h) => `${h.tipo}${h.dolares}`)).size < 2) return null;
  return { columnas: halladas, sobran: l.trozos.filter((t) => SOBRANTE.test(plano(t.texto))) };
}

const columnaDe = (columnas: Titulo[], fin: number): Titulo => columnas.reduce((a, b) => (Math.abs(b.fin - fin) < Math.abs(a.fin - fin) ? b : a));

/** El texto del movimiento sin esas columnas. Si no quedara descripcion, se deja completo */
function sinSobrantes(l: Linea, sobran: Linea["trozos"]): string {
  const completo = plano(l.texto);
  if (!sobran.length || l.trozos.length < 3) return completo;
  const quedan = l.trozos.filter((t) => importes(t.texto).length || !sobran.some((s) => t.x < s.fin && t.fin > s.x && t.x >= s.x - 25));
  const texto = plano(quedan.map((t) => t.texto).join(" "));
  return quedan.length < l.trozos.length && completo === plano(l.trozos.map((t) => t.texto).join(" ")) && /[A-Z]{3}/.test(texto.replace(new RegExp(`\\b(?:${MES})\\b`, "g"), "")) ? texto : completo;
}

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
  const otras = titulos.map((_, i) => i).filter((i) => i !== fecha && !montos.includes(i) && !es(titulos[i], TITULOS.saldo) && !es(titulos[i], TITULOS.fecha) && !es(titulos[i], /^(?:LUGAR|CANAL|OFICINA|SUCURSAL)\b/));
  const origen = otras.find((i) => es(titulos[i], TITULOS.origen));
  const destino = otras.find((i) => es(titulos[i], TITULOS.destino));
  // Un solo monto no es "columna de cargos": quien decide es el signo o el texto
  const enSaldo = titulos.findIndex((v, i) => i !== fecha && es(v, TITULOS.saldo));
  const numero = (v: Celda) => (typeof v === "number" ? v : Number(String(v ?? "").replace(/S\/\.?|US\$|PEN|[\s,]/gi, "") || NaN));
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
        const n = numero(v);
        return Number.isFinite(n) && n !== 0 ? [[n, i]] : typeof v === "string" && /\d/.test(v) ? [[v, i]] : [];
      });
      const saldo = enSaldo < 0 ? NaN : numero(f[enSaldo]);
      // "SALDO INICIAL": no es un movimiento, pero dice desde donde se cuenta
      const rotulo = f.find((v) => es(v, /^SALDO (?:ANTERIOR|INICIAL|FINAL|ACTUAL)\b/));
      if (rotulo && !importesFila.length && Number.isFinite(saldo)) return linea([[rotulo, 0], [saldo, 1]]);
      if (!cuando || !importesFila.length) return [];
      // De las dos personas interesa la otra: quien envio, si es dinero recibido; si no, quien lo recibio
      const recibido = !otras.some((i) => es(f[i], PAGASTE)) && otras.some((i) => es(f[i], RECIBIDO));
      const sobra = recibido ? destino : origen;
      // Los numeros sueltos (operacion, telefono) no describen nada
      const textos = otras.flatMap((i): [Celda, number][] => (typeof f[i] === "string" && !(i === sobra && (recibido ? origen : destino) !== undefined) && /[A-Za-z]/.test(f[i]) ? [[i === origen || i === destino ? f[i].replace(/\*+$/, "") : f[i], i]] : []));
      const filas = linea([[cuando, 0], ...textos, ...importesFila]);
      return Number.isFinite(saldo) ? filas.map((l) => ({ ...l, saldo })) : filas;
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

/** "1.234,56" en todo el archivo: se pasa a "1,234.56" */
export function conPunto(lineas: Linea[]): Linea[] {
  if (lineas.some((l) => importes(l.texto).length) || !lineas.some((l) => l.texto.match(CON_COMA))) return lineas;
  const punto = (s: string) => s.replace(CON_COMA, (v) => v.replaceAll(".", "").replace(",", "."));
  return lineas.map((l) => ({ ...l, texto: punto(l.texto), trozos: l.trozos.map((t) => ({ ...t, texto: punto(t.texto) })) }));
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
  const dosMonedas = textos.some((t) => /SOLES.*DOLARES|S\/.*US\$/.test(t) && !importes(t).length);
  for (const [i, t] of textos.entries()) {
    if (!TOTAL_BANCO.test(t) || /ANTERIOR/.test(t)) continue;
    const aqui = importes(t);
    const banco = (aqui.length ? aqui : importes(textos[i + 1] ?? "")).find((v) => posibles.some((p) => Math.abs(p - v) < 0.015));
    if (banco !== undefined && banco > 0) return { banco, leido, coincide: true };
    if (aqui.length && !/US\$|DOLAR|USD/.test(t)) declarado ||= dosMonedas && aqui.length === 2 ? aqui[0] : aqui.at(-1)!;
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

/** Lo que dicen los saldos de una cuenta: `falla` es el primer movimiento desde el que dejan de cuadrar */
export type SaldoCuenta = { coincide: boolean; /** Lo que quedo en la cuenta y de que dia es, si los saldos cuadran */ final?: { monto: number; hasta: string }; falla?: { Fecha: string; Descripcion: string } };
type ConSaldo = { c: Consumo; /** Con signo: lo que sale va en negativo */ valor: number; saldo: number | null };

/** Con saldo por movimiento, el banco mismo dice si entro o salio. undefined: no se puede saber. */
function direccionPorSaldo(filas: { monto: number; saldo: number | null }[], inicial: number | null): (boolean | undefined)[] {
  const probar = (otra: number) => filas.map((f, i) => {
    const vecina = filas[i + otra];
    const previo = vecina ? vecina.saldo : inicial;
    if (f.saldo === null || previo == null) return undefined;
    const d = centimos(f.saldo - previo);
    return Math.abs(Math.abs(d) - f.monto) < 0.015 ? d < 0 : undefined;
  });
  const cuantas = (l: (boolean | undefined)[]) => l.filter((x) => x !== undefined).length;
  // La lista puede ir de lo mas antiguo a lo mas nuevo, o al reves
  const [antes, despues] = [probar(-1), probar(1)];
  const mejor = cuantas(antes) >= cuantas(despues) ? antes : despues;
  return cuantas(mejor) * 2 >= filas.length ? mejor : filas.map(() => undefined);
}

/** Cada saldo impreso debe ser el anterior mas lo que entro y menos lo que salio. null: el archivo no trae saldos suficientes. */
function comprobarSaldos(filas: ConSaldo[], inicial: number | null, finales: number[], explicito: number | null): SaldoCuenta | null {
  const hasta = filas.reduce((m, f) => (f.c.Fecha > m ? f.c.Fecha : m), "");
  const recorrer = (lista: ConSaldo[], desde: number | null): { n: number; falla?: ConSaldo; final?: number } => {
    let [previo, suma, n] = [desde, 0, 0];
    for (const f of lista) {
      suma = centimos(suma + f.valor);
      if (f.saldo === null) continue;
      if (previo !== null) {
        if (Math.abs(previo + suma - f.saldo) > 0.015) return { n, falla: f };
        n++;
      }
      [previo, suma] = [f.saldo, 0];
    }
    // Solo si la lista termina en el ultimo dia
    return { n, ...(previo !== null && lista.at(-1)?.c.Fecha === hasta ? { final: centimos(previo + suma) } : {}) };
  };
  if (filas.filter((f) => f.saldo !== null).length >= 2) {
    const [a, b] = [recorrer(filas, inicial), recorrer([...filas].reverse(), inicial)];
    const mejor = !a.falla || (b.falla && a.n >= b.n) ? a : b;
    return mejor.falla ? { coincide: false, falla: { Fecha: mejor.falla.c.Fecha, Descripcion: mejor.falla.c.Descripcion } } : mejor.n ? { coincide: true, ...(mejor.final === undefined ? {} : { final: { monto: mejor.final, hasta } }) } : null;
  }
  if (inicial === null || !filas.length) return null;
  const calculado = centimos(filas.reduce((s, f) => s + f.valor, inicial));
  if (finales.some((v) => Math.abs(v - calculado) < 0.015)) return { coincide: true, final: { monto: calculado, hasta } };
  return explicito === null ? null : { coincide: false };
}

type Estado = { consumos: Consumo[]; signos: Signos; /** Solo en cuentas y billeteras */ saldo: SaldoCuenta | null; ultimos4: string | null; total: ReturnType<typeof comprobar>;
  /** Un elemento por cada estado del archivo, del mas reciente al mas antiguo */
  periodos: { hasta: string; total: ReturnType<typeof comprobar>; linea: LineaEstado | null }[];
  /** hay fechas sin anio y el archivo no dice de cuando es; se toma `hoy` como referencia */
  anioSupuesto: boolean };

/**
 * No depende de un banco: busca fechas, columnas e importes. Si nada empieza con una fecha,
 * la busca en cualquier parte de la linea.
 */
export function leerEstado(originales: Linea[], hoy = new Date(), /** Debito o billetera: ahi el signo menos es dinero que sale */ cuenta = false, /** Solo en credito */ alReves?: ComprasSon): Estado {
  const lineas = conPunto(originales);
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
  if (tramos.length < 2) return leerLineas(lineas, hoy, cuenta, titulares, fechaDelEstado(textos, hoy, CORTE) ?? tramos[0]?.hasta ?? fechaDelEstado(textos, hoy, PAGO), alReves);

  const leidos = tramos.map((t) => ({ ...leerLineas(t.lineas, hoy, cuenta, titulares, t.hasta, alReves), hasta: enTexto(t.hasta) })).sort((a, b) => b.hasta.localeCompare(a.hasta));
  const totales = leidos.flatMap((e) => e.total ?? []);
  const suma = (c: "banco" | "leido") => centimos(totales.reduce((s, t) => s + t[c], 0));
  return {
    consumos: leidos.flatMap((e) => e.consumos.map((c) => ({ ...c, periodo: e.hasta }))),
    ultimos4: leidos.find((e) => e.ultimos4)?.ultimos4 ?? null,
    anioSupuesto: false,
    signos: (["dudoso", "invertido", "todas"] as const).find((s) => leidos.some((e) => e.signos === s)) ?? "normal",
    total: totales.length ? { banco: suma("banco"), leido: suma("leido"), coincide: totales.every((t) => t.coincide) } : null,
    saldo: leidos.find((e) => e.saldo && !e.saldo.coincide)?.saldo ?? leidos.find((e) => e.saldo)?.saldo ?? null,
    periodos: leidos.flatMap((e) => e.periodos),
  };
}

function leerLineas(lineas: Linea[], hoy: Date, cuenta: boolean, titulares: string[][], corte: Date | null, alReves?: ComprasSon): Estado {
  const impresa = corte ? null : fechaImpresa(lineas.map((l) => plano(l.texto)), hoy);
  const referencia = corte ?? impresa ?? hoy;
  let anioSupuesto = false;
  const consumos: Consumo[] = [];
  let ultimos4: string | null = null;
  let columnas: Titulo[] | null = null;
  let sobran: Linea["trozos"] = [];
  let previa: Linea | null = null;
  let saldoAnterior = 0;
  let saldoInicial: number | null = null;
  /** Lo que el banco pasa de saldo a favor a cuotas: no es un gasto, pero entra en su total */
  let traspaso = 0;
  const sinFecha: Consumo[] = [];
  /** Por cada consumo, si vino con signo menos y si lo dice su columna */
  const signos: { menos: boolean; columna: Columna | null; saldo: number | null }[] = [];
  for (const l of lineas) {
    const titulos = encabezado(l);
    // "Tipo de" puede ir una linea mas arriba que los demas titulos
    if (titulos) ({ columnas, sobran } = { ...titulos, sobran: [...titulos.sobran, ...(previa && !importes(previa.texto).length ? previa.trozos.filter((t) => /^TIPO\b/.test(plano(t.texto))) : [])] });
    previa = l;
    const texto = sinSobrantes(l, sobran);
    ultimos4 ??= /(?:\*{2,}|X{2,}|•{2,})[ -]*(\d{4})(?!\d)/.exec(plano(l.texto))?.[1] ?? null;

    const primera = fechaInicial(texto, referencia);
    if (!primera) {
      const [valor] = importes(texto);
      if (/^(?:(?:SALDO|DEUDA) (?:DEL MES )?|PAGO TOTAL DEL MES (?:DEL )?PERIODO (?:DE FACTURACION )?)ANTERIOR\b/.test(texto) && valor) saldoAnterior = valor;
      if (cuenta && /^SALDO (?:ANTERIOR|INICIAL)\b/.test(texto) && valor !== undefined) saldoInicial ??= valor;
      if (corte && valor > 0 && CARGO_SIN_FECHA.test(texto) && !/%/.test(texto)) {
        const Descripcion = texto.replace(IMPORTE, " ").replace(/\s+/g, " ").trim().slice(0, 255);
        // Puede traer uno en soles y otro en dolares: lo dice la columna
        const cargos = l.trozos.flatMap((t) => { const v = importes(t.texto); return v.length === 1 && v[0] > 0 ? [{ v: v[0], dolares: !!columnas && columnaDe(columnas, t.fin).dolares }] : []; });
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
    let itf = 0;
    let enDolares = false;
    let saldo: number | null = l.saldo ?? null;
    if (columnas) {
      for (const t of l.trozos) {
        const [v] = importes(t.texto);
        if (v === undefined || importes(t.texto).length > 1) continue;
        const cerca = columnaDe(columnas, t.fin);
        if (cerca.tipo === "saldo") { saldo = v; continue; }
        if (cerca.tipo === "itf") itf = Math.abs(v);
        if (!v || cerca.tipo === "itf" || cerca.tipo === "otra") continue;
        monto = v;
        columna = cerca.tipo;
        enDolares = cerca.dolares;
      }
    }
    if (!monto) monto = importes(resto).filter((v) => v !== 0).at(-1) ?? 0;
    if (!monto) continue;

    const dolares = enDolares || (columna !== "soles" && /US\$|\bUSD\b/.test(resto));
    // 50.00 CR, (50.00), - 50.00 o + 50.00: dinero a favor
    const aFavor = /\.\d{2} ?CR\b|\((?:S\/\.? ?|US\$ ?)?[\d,]+\.\d{2}\)|(?:^| )[-+] ?(?:S\/\.? ?|US\$ ?)?[\d,]+\.\d{2}(?!\d)/.test(resto);
    const Descripcion = resto.replace(/(\.\d{2}) ?CR\b/g, "$1").replace(IMPORTE, " ").replace(/(?:US\$|S\/\.?|\bUSD\b|\bPEN\b)/g, " ").replace(/\d+(?:\.\d+)? ?%/g, " ").replace(/\s+/g, " ")
      .replace(/\( *\)/g, " ").replace(/^[\s\-.*]+|[\s\-+*]+$/g, "").replace(/ PE CONSUMO$| (?:CONSUMO|CARGO)$/, "").slice(0, 255);
    if (/^SALDO A FAVOR\b/.test(Descripcion) && columna !== "dolares") traspaso += monto;
    if (!Descripcion || OMITIR.test(Descripcion)) continue;
    if (!corte && !impresa && !(segunda ?? primera).conAnio) anioSupuesto = true;
    signos.push({ menos: monto < 0 || /(?:^| )- ?(?:S\/\.? ?|US\$ ?)?[\d,]+\.\d{2}(?!\d)|\((?:S\/\.? ?|US\$ ?)?[\d,]+\.\d{2}\)/.test(resto), columna, saldo: itf && saldo !== null ? centimos(saldo + itf) : saldo });
    consumos.push({
      Fecha,
      Descripcion,
      Monto: centimos(Math.abs(monto)),
      Moneda: dolares ? "USD" : "PEN",
      tipo: monto < 0 || aFavor || columna === "abono" || ABONO.test(Descripcion) || (!cuenta && esPagoTarjeta(Descripcion)) ? "abono" : CARGO.test(Descripcion) ? "cargo" : "compra",
      cuota: leerCuota(Descripcion),
      ...(Hora && Hora !== "00:00" ? { Hora } : {}), // a las 0:00 el banco solo puso el dia
    });
    // El impuesto en su propia columna es otro cargo, y el saldo impreso ya lo desconto
    if (itf) {
      signos.push({ menos: true, columna: "cargo", saldo });
      consumos.push({ Fecha, Descripcion: "ITF", Monto: itf, Moneda: dolares ? "USD" : "PEN", tipo: "cargo", cuota: null });
    }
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
  let saldo: SaldoCuenta | null = null;
  if (cuenta) {
    let [salidas, entradas] = [0, 0];
    const conSigno = signos.some((s) => s.menos);
    const porSaldo = direccionPorSaldo(consumos.map((c, i) => ({ monto: c.Monto, saldo: signos[i].saldo })), saldoInicial);
    const filas: ConSaldo[] = [];
    consumos.forEach((c, i) => {
      const { menos, columna } = signos[i];
      const sale = columna === "cargo" || (columna !== "abono" && (porSaldo[i] ?? (conSigno ? menos : PAGASTE.test(c.Descripcion) || !RECIBIDO.test(c.Descripcion))));
      filas.push({ c, valor: sale ? -c.Monto : c.Monto, saldo: signos[i].saldo });
      if (sale) salidas += c.Monto;
      else entradas += c.Monto;
      if (ENTRE_CUENTAS.test(c.Descripcion) || esTitular(c.Descripcion, titulares)) c.interno = "propio";
      else if (sale && esPagoTarjeta(c.Descripcion)) c.interno = "tarjeta";
      if (c.interno && sale) c.sale = true;
      c.tipo = !sale || c.interno ? "abono" : CARGO.test(c.Descripcion) ? "cargo" : "compra";
      // Basta a quien se pago; un "1/2" en el mensaje no es una cuota
      if (PAGASTE.test(c.Descripcion)) Object.assign(c, { Descripcion: c.Descripcion.replace(/^PAGASTE (?=\S)/, ""), cuota: null });
    });
    const textos = lineas.map((l) => plano(l.texto));
    totalCuenta = comprobarCuenta(textos, centimos(salidas), centimos(entradas));
    // El saldo final puede estar en su linea o, en un cuadro, en la de arriba o la de abajo
    const solo = (t = "") => (/^(?:S\/\.? ?)?-?[\d,]*\.\d{2}$/.test(t) ? importes(t) : []);
    const finales = textos.flatMap((t, i) => (/^SALDO(?! (?:ANTERIOR|INICIAL)\b)/.test(t) ? [...importes(t), ...solo(textos[i - 1]), ...solo(textos[i + 1])] : []));
    const explicito = textos.flatMap((t) => (/^(?:NUEVO SALDO|SALDO (?:FINAL|ACTUAL|AL CIERRE|A SU FAVOR))\b/.test(t) ? importes(t).slice(-1) : [])).at(-1) ?? null;
    saldo = comprobarSaldos(filas, saldoInicial, finales, explicito);
    // Con los totales del banco ya comprobados, un saldo suelto no es motivo de duda
    if (totalCuenta?.coincide && saldo && !saldo.coincide) saldo = null;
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
    ultimos4, anioSupuesto, signos: orden, saldo, total, periodos: [{ hasta, total, linea }],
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

/* ------------------------------ Diagnostico ------------------------------ */

const BANCOS: [string, RegExp][] = [
  ["Yape", /\bYAPE\b/], ["Plin", /\bPLIN\b/], ["iO", /\bTARJETA IO\b|^IO\b/], ["BCP", /\bBCP\b|VIABCP|BANCO DE CREDITO DEL PERU/], ["Interbank", /INTERBANK|BANCO INTERNACIONAL DEL PERU/], ["BBVA", /\bBBVA\b/],
  ["Scotiabank", /SCOTIABANK/], ["BanBif", /BANBIF/], ["Pichincha", /PICHINCHA/], ["Falabella", /FALABELLA/], ["Ripley", /RIPLEY/], ["Banco de la Nación", /BANCO DE LA NACION/], ["Mibanco", /MIBANCO/], ["GNB", /BANCO GNB/],
];
export const NOMBRES_BANCOS = BANCOS.map(([nombre]) => nombre);
/** La tarjeta iO y Yape son del BCP: sus archivos pueden nombrarlo */
const delBcp = (b: string) => (b === "iO" || b === "Yape" ? "BCP" : b);
/** Solo si se conocen los dos y son distintos */
export const otroBanco = (a: string | null, b: string | null): boolean => !!a && !!b && delBcp(a) !== delBcp(b);
/** "Banco de Crédito BCP" -> "BCP" */
export const bancoDeTexto = (s: string): string | null => BANCOS.find(([, re]) => re.test(plano(s)))?.[0] ?? null;

/** De que banco es el archivo, segun sus titulos. Los movimientos no cuentan: pueden nombrar a otro. null: no se sabe. */
export function detectarBanco(lineas: Linea[]): string | null {
  const textos = lineas.map((l) => plano(l.texto));
  // El Excel de Yape no dice su nombre en el titulo
  if (textos.filter((t) => /\b(?:PAGASTE|TE PAGO)\b/.test(t)).length >= 2) return "Yape";
  const titulos = textos.filter((t) => !importes(t).length && !/^\d{1,2}[ /.-]?(?:\d{1,2}\b|[A-Z]{3})/.test(t));
  const veces = new Map<string, number>();
  for (const t of titulos.slice(0, 60)) for (const [nombre, re] of BANCOS.slice(2)) if (re.test(t)) veces.set(nombre, (veces.get(nombre) ?? 0) + 1);
  const [uno, dos] = [...veces].sort((a, b) => b[1] - a[1]);
  return uno && uno[1] !== dos?.[1] ? uno[0] : null;
}

/** Que le paso a un archivo importado. Son codigos: nunca se copia nada de lo que dice el archivo. */
export const MOTIVOS = {
  ILEGIBLE: "No se pudo abrir el archivo", SIN_TEXTO: "No trae texto: parece una imagen escaneada", SIN_IMPORTES: "No se encontraron importes", SIN_FECHAS: "No se encontraron fechas", FORMATO: "Tiene fechas e importes, pero en un orden que aún no se reconoce",
  TOTAL: "La suma no coincide con el total del banco", SALDO: "Los saldos del banco no cuadran con lo leído", SIGNOS: "No queda claro qué es compra y qué es pago", ANIO: "No indica el año", BANCO: "Es de otro banco",
  SIN_MES: "No se reconoció el mes", SIN_MONTOS: "No se reconocieron todos los montos", SIN_IDENTIFICAR: "Hay un descuento sin identificar", NO_SUMA: "No suma el neto de la boleta",
} as const;
export type Motivo = keyof typeof MOTIVOS;

const CON_COMA_UNA = new RegExp(CON_COMA.source);
/** Por que no salio nada de un archivo. */
export function porQueVacio(lineas: Linea[]): Motivo {
  const textos = lineas.map((l) => plano(l.texto));
  if (textos.join("").length < 40) return "SIN_TEXTO";
  if (!textos.some((t) => importes(t).length || CON_COMA_UNA.test(t))) return "SIN_IMPORTES";
  if (!textos.some((t) => FECHA_TEXTO.test(t) || FECHA_NUMERO.test(t) || fechasCompletas(t).length)) return "SIN_FECHAS";
  return "FORMATO";
}
