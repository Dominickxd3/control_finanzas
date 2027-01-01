/* Entiende lo que la persona escribe al bot. Sin red ni base: solo texto. */
import { parseDate, plano, proximoDia, toDateInputValue, type CierreLeido } from '@cf/shared';

export type Medio = { Id: number; Banco: string; Alias: string; Ultimos4?: string | null };
export type Anotacion = { Monto: number; ingreso: boolean; Descripcion: string; Fecha: string; esHoy: boolean; TarjetaId: number | null;
  /** Lo dijo: no hay que preguntarle con que pago */
  efectivo?: true };

const IMPORTE = String.raw`(?:S\/\.? ?)?(\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?|\d+(?:[.,]\d{1,2})?)(?: ?(?:SOL(?:ES)?|LUCAS?)\b)?`;
const importe = (s: string) => Number(/^\d{1,3}(?:,\d{3})+/.test(s) ? s.replaceAll(',', '') : s.replace(',', '.'));
const masDias = (f: Date, n: number) => new Date(f.getFullYear(), f.getMonth(), f.getDate() + n);
/** 28/12: el mas reciente que no sea futuro. null si ese dia no existe */
function diaDe(d: string, m: string, a: string | undefined, hoy: Date): Date | null {
  const anio = a ? Number(a.length === 2 ? `20${a}` : a) : hoy.getFullYear();
  const f = new Date(anio, Number(m) - 1, Number(d));
  if (f.getDate() !== Number(d) || f.getMonth() !== Number(m) - 1) return null;
  return !a && f > hoy ? new Date(anio - 1, Number(m) - 1, Number(d)) : f;
}

const NUMEROS: Record<string, number> = {
  DOS: 2, TRES: 3, CUATRO: 4, CINCO: 5, SEIS: 6, SIETE: 7, OCHO: 8, NUEVE: 9, DIEZ: 10, ONCE: 11, DOCE: 12, TRECE: 13, CATORCE: 14, QUINCE: 15,
  DIECISEIS: 16, DIECISIETE: 17, DIECIOCHO: 18, DIECINUEVE: 19, VEINTE: 20, VEINTIUN: 21, VEINTIDOS: 22, VEINTITRES: 23, VEINTICUATRO: 24, VEINTICINCO: 25,
  VEINTISEIS: 26, VEINTISIETE: 27, VEINTIOCHO: 28, VEINTINUEVE: 29, TREINTA: 30, CUARENTA: 40, CINCUENTA: 50, SESENTA: 60, SETENTA: 70, OCHENTA: 80, NOVENTA: 90,
  CIEN: 100, DOSCIENTOS: 200, TRESCIENTOS: 300, CUATROCIENTOS: 400, QUINIENTOS: 500, SEISCIENTOS: 600, SETECIENTOS: 700, OCHOCIENTOS: 800, NOVECIENTOS: 900, MIL: 1000,
};
/** "quince soles" -> "15 soles", "treinta y cinco" -> "35". Solo si no hay ya un numero escrito */
function conCifras(texto: string): string {
  if (/\d/.test(texto)) return texto;
  const p = texto.split(' ');
  const i = p.findIndex((x) => plano(x) in NUMEROS);
  if (i < 0) return texto;
  const [n, sigue] = [NUMEROS[plano(p[i])], NUMEROS[plano(p[i + 2] ?? '')]];
  const doble = n >= 30 && n < 100 && plano(p[i + 1] ?? '') === 'Y' && sigue < 10;
  return [...p.slice(0, i), String(doble ? n + sigue : n), ...p.slice(i + (doble ? 3 : 1))].join(' ');
}

const DIAS = ['DOMINGO', 'LUNES', 'MARTES', 'MIERCOLES', 'JUEVES', 'VIERNES', 'SABADO'];
/** "el lunes" y "el 28 de diciembre" se leen como 28/12; el lunes, el ultimo que paso */
function conFechas(texto: string, hoy: Date): string {
  const corta = (f: Date) => `${f.getDate()}/${f.getMonth() + 1}/${f.getFullYear()}`;
  return texto
    .replace(/(\d{1,2}) de ([a-z]+)(?: (?:de|del) (\d{4}))?/gi, (todo, d: string, mes: string, a?: string) => {
      const m = MESES.indexOf(plano(mes).replace('SEPTIEMBRE', 'SETIEMBRE'));
      return m < 0 ? todo : `${d}/${m + 1}${a ? `/${a}` : ''}`;
    })
    .replace(/(^| )(?:el )?(?:(?:d[ií]a )?(domingo|lunes|martes|mi[eé]rcoles|jueves|viernes|s[aá]bado)(?: pasado)?)(?= |$)/i, (_t, antes: string, dia: string) =>
      `${antes}${corta(masDias(hoy, -((hoy.getDay() - DIAS.indexOf(plano(dia)) + 7) % 7 || 7)))}`);
}

/** "con yape", "con gold", "con 1234": la tarjeta, solo si es una sola */
function medioDe(texto: string, medios: Medio[]): number | null {
  const palabras = plano(texto).split(/[^A-Z0-9]+/).filter((p) => p.length > 2 && !/^(?:TARJETA|LAS|LOS)$/.test(p));
  if (!palabras.length) return null;
  const suyos = medios.filter((t) => { const nombre = plano(`${t.Banco} ${t.Alias} ${t.Ultimos4 ?? ''}`).split(/[^A-Z0-9]+/); return palabras.every((p) => nombre.includes(p)); });
  return suyos.length === 1 ? suyos[0].Id : null;
}

/** Separa el dia del resto. Sin dia, hoy; null si esa fecha no existe o no ha llegado */
function sacarFecha(original: string, hoy: Date): { texto: string; fecha: Date } | null {
  let texto = original;
  const quitar = (re: RegExp) => { const m = re.exec(texto); if (m) texto = texto.replace(m[0], ' ').replace(/\s+/g, ' ').trim(); return m; };
  const dia = quitar(/(?:^| )(?:el )?(\d{1,2})\/(\d{1,2})(?:\/(\d{4}|\d{2}))?(?= |$)/i);
  if (dia) {
    const fecha = diaDe(dia[1], dia[2], dia[3], hoy);
    return fecha && fecha <= hoy ? { texto, fecha } : null;
  }
  if (quitar(/(?:^| )(?:anteayer|antes de ayer)(?= |$)/i)) return { texto, fecha: masDias(hoy, -2) };
  if (quitar(/(?:^| )ayer(?= |$)/i)) return { texto, fecha: masDias(hoy, -1) };
  quitar(/(?:^| )hoy(?= |$)/i);
  return { texto, fecha: hoy };
}

export type PagoDicho = { TarjetaId?: number; CuentaId?: number; Monto?: number; Fecha: string; /** Hay uno igual: se pregunto si es otro */ Otro?: boolean };
/**
 * "pagué la tarjeta", "pagué 200 de la gold con bcp ayer": lo que se pago es una tarjeta de credito.
 * "pagué 30 de luz con la gold" no: ahi la tarjeta es con que se pago. null si no es un pago de tarjeta.
 */
export function leerPago(original: string, medios: (Medio & { Tipo: string })[], ahora: Date): PagoDicho | 'dudoso' | null {
  const hoy = masDias(ahora, 0);
  const limpio = conFechas(original.replace(/\s+/g, ' ').trim().replace(/[.!]+$/, ''), hoy);
  if (!/^(?:(?:ya|hoy|ayer|el [\d/]+) )?(?:ya )?(?:pagu[eé]|he pagado|abon[eé]|cancel[eé]|pago (?:de|a)) /i.test(limpio)) return null;
  const sacada = sacarFecha(limpio, hoy);
  const resto = (sacada?.texto ?? limpio).replace(/^(?:ya )?(?:pagu[eé]|he pagado|abon[eé]|cancel[eé]|pago (?:de|a)) /i, '');
  const [que, de] = resto.split(/ (?:con|desde|por) (?=\D)/i);
  const finales = medios.map((m) => m.Ultimos4).filter(Boolean);
  const palabras = que.split(' ');
  // Los 4 digitos de una tarjeta suya no son el monto
  const nombre = palabras.filter((p) => finales.includes(p) || !/\d/.test(p));
  const monto = conCifras(palabras.filter((p) => !nombre.includes(p)).join(' ') || nombre.filter((p) => !finales.includes(p)).join(' '));
  const objeto = nombre.map(plano).filter((p) => !/^(?:LA|LAS|MI|MIS|UNA|DE|DEL|A|AL|EN|EL|SOLES?|S\/|CREDITO|TARJETA)$/.test(p) && !(p in NUMEROS)).join(' ');
  const TarjetaId = objeto ? medioDe(objeto, medios.filter((m) => m.Tipo === 'C')) ?? undefined : undefined;
  if (objeto ? !TarjetaId : !/\btarjeta\b/i.test(que)) return null;
  if (!sacada) return 'dudoso';
  const m = new RegExp(`(?:^| )${IMPORTE}(?= |$)`, 'i').exec(monto);
  const Monto = m ? importe(m[1]) : undefined;
  return { TarjetaId, Monto: Monto || undefined, CuentaId: (de && medioDe(de, medios.filter((x) => x.Tipo === 'D'))) || undefined, Fecha: toDateInputValue(sacada.fecha) };
}

/**
 * "15.50 almuerzo", "almuerzo 15.50 ayer con yape", "+200 venta". El monto va al inicio o al final.
 * null si no parece una anotacion; 'dudoso' si no se sabe cual numero es el monto.
 */
export function leerAnotacion(original: string, medios: Medio[], ahora: Date): Anotacion | 'dudoso' | null {
  const hoy = masDias(ahora, 0);
  let texto = conCifras(conFechas(original.replace(/\s+/g, ' ').trim().replace(/[.!]+$/, ''), hoy));
  const quitar = (re: RegExp) => { const m = re.exec(texto); if (m) texto = texto.replace(m[0], ' ').replace(/\s+/g, ' ').trim(); return m; };
  const sacada = sacarFecha(texto, hoy);
  if (!sacada) return 'dudoso';
  texto = sacada.texto;
  const fecha = sacada.fecha;

  const con = / (?:con|por) ((?:[^ ]+ ){0,3}[^ ]+)$/i.exec(texto);
  let TarjetaId = con && medioDe(con[1], medios);
  if (TarjetaId) texto = texto.slice(0, con!.index);

  const efectivo = !!quitar(/ (?:(?:en|con) )?efectivo$/i);
  const RECIBIO = /^(?:recib[ií]|cobr[eé]|gan[eé]|me (?:pagaron|depositaron|yapearon|dieron)) /i;
  const ingreso = /^\+/.test(texto) || RECIBIO.test(texto);
  texto = texto.replace(/^\+ ?/, '').replace(RECIBIO, '').replace(/^(?:me )?(?:gast[eé]|pagu[eé]|compr[eé]|an[oó]ta(?:me)?|reg[ií]stra(?:me)?) /i, '');
  const inicio = new RegExp(`^${IMPORTE}(?: |$)`, 'i').exec(texto);
  const fin = new RegExp(`(?:^| )${IMPORTE}$`, 'i').exec(texto);
  // "cena 20 con Juan": en medio, solo si es el unico numero
  const medio = !inicio && !fin && (texto.match(/\d+(?:[.,]\d+)*/g) ?? []).length === 1 ? new RegExp(` ${IMPORTE} `, 'i').exec(texto) : null;
  let m = inicio ?? fin ?? medio;
  if (!m) return null;
  if (inicio && fin && fin.index > 0) {
    // "2 panes 5.00": el que trae centimos o S/ es el monto
    const [a, b] = [inicio, fin].map((x) => /[.,]\d{1,2}$/.test(x[1]) || /S\//i.test(x[0]));
    if (a === b) return 'dudoso';
    m = a ? inicio : fin;
  }
  const Monto = importe(m[1]);
  const Descripcion = `${texto.slice(0, m.index)} ${texto.slice(m.index + m[0].length)}`.trim().replace(/^(?:me )?(?:gast[eé]|pagu[eé]|compr[eé])(?= )/i, '').trim().replace(/^(?:(?:en|de|por) )?(?:un|una|unos|unas|el|la|los|las) (?=.)|^(?:en|de|por) /i, '').replace(/ (?:en|de|por|a)$/i, '').trim();
  if (!(Monto > 0) || Monto > 9_999_999) return 'dudoso';
  // "5 yape": el medio sin decir "con"
  if (!TarjetaId && !con) TarjetaId = medioDe(Descripcion.split(' ').at(-1) ?? '', medios);
  return { Monto, ingreso, Descripcion: Descripcion.slice(0, 200), Fecha: toDateInputValue(fecha), esHoy: +fecha === +hoy, TarjetaId, ...(efectivo ? { efectivo } : {}) };
}

const MESES = ['ENERO', 'FEBRERO', 'MARZO', 'ABRIL', 'MAYO', 'JUNIO', 'JULIO', 'AGOSTO', 'SETIEMBRE', 'OCTUBRE', 'NOVIEMBRE', 'DICIEMBRE'];
const PIDE = /^(?:\/|QUE (?:GASTE|COMPRE)|GASTOS|INGRESOS|MUESTRA(?:ME)?|MOSTRAR|MANDAME|ENVIAME|PASAME|VER|DAME|QUIERO VER|(?:MI |EL )?(?:ESTADO DE CUENTA|PERIODO|CIERRE DE))|\b(?:PDF|REPORTES?|RESUMEN|CUANTO|EN QUE (?:GAST|SE ME|SE FUE))/;
const SOLO_FECHA = new RegExp(`^(?:HOY|AYER|(?:ESTA |LA )?SEMANA(?: PASADA)?|(?:ESTE |EL )?MES(?: PASADO)?|${MESES.join('|')}|SEPTIEMBRE)(?: (?:DE )?20\\d{2})?$`);
export type Periodo = { desde: string; hasta: string; nombre: string;
  /** No dijo cuando: es el mes en curso porque algo hay que mostrar */
  suelto?: true };

/** "reporte de noviembre", "hoy", "/mes", "gastos del 1/12 al 15/12". null si no pide un reporte. */
export function leerPeriodo(original: string, ahora: Date): Periodo | null {
  const t = plano(original).replace(/[¿?¡!.]/g, ' ').replace(/\s+/g, ' ').trim();
  const limpio = t.replace(/^\//, '');
  if (!PIDE.test(t) && !SOLO_FECHA.test(limpio)) return null;
  const hoy = masDias(ahora, 0);
  const de = (desde: Date, hasta: Date, nombre: string) => ({ desde: toDateInputValue(desde), hasta: toDateInputValue(hasta), nombre });
  const mes = (a: number, m: number) => { const f = new Date(a, m, 1); return de(f, new Date(a, m + 1, 0), `${MESES[f.getMonth()][0]}${MESES[f.getMonth()].slice(1).toLowerCase()} de ${f.getFullYear()}`); };
  const rango = /(\d{1,2})\/(\d{1,2})(?:\/(\d{4}|\d{2}))? (?:AL?|HASTA)(?: EL)? (\d{1,2})\/(\d{1,2})(?:\/(\d{4}|\d{2}))?/.exec(t);
  if (rango) {
    const [a, b] = [diaDe(rango[1], rango[2], rango[3], hoy), diaDe(rango[4], rango[5], rango[6], hoy)];
    return a && b && a <= b ? de(a, b, `Del ${rango[1]}/${rango[2]} al ${rango[4]}/${rango[5]}`) : null;
  }
  const uno = /(\d{1,2})\/(\d{1,2})(?:\/(\d{4}|\d{2}))?/.exec(conFechas(t, hoy));
  if (uno) {
    const f = diaDe(uno[1], uno[2], uno[3], hoy);
    return f && f <= hoy ? de(f, f, `El ${f.getDate()} de ${MESES[f.getMonth()].toLowerCase()}`) : null;
  }
  if (/\bAYER\b/.test(t)) return de(masDias(hoy, -1), masDias(hoy, -1), 'Ayer');
  if (/\bHOY\b/.test(t)) return de(hoy, hoy, 'Hoy');
  if (/\bSEMANA\b/.test(t)) {
    const lunes = masDias(hoy, -((hoy.getDay() + 6) % 7) - (/PASADA/.test(t) ? 7 : 0));
    return /PASADA/.test(t) ? de(lunes, masDias(lunes, 6), 'Semana pasada') : de(lunes, hoy, 'Esta semana');
  }
  const i = MESES.findIndex((m) => new RegExp(`\\b${m === 'SETIEMBRE' ? 'SEP?TIEMBRE' : m}\\b`).test(t));
  if (i >= 0) {
    const anio = Number(/\b(20\d{2})\b/.exec(t)?.[1]) || (i > hoy.getMonth() ? hoy.getFullYear() - 1 : hoy.getFullYear());
    return mes(anio, i);
  }
  if (/MES PASADO/.test(t)) return mes(hoy.getFullYear(), hoy.getMonth() - 1);
  const actual = mes(hoy.getFullYear(), hoy.getMonth());
  return /\bMES\b/.test(t) ? actual : { ...actual, suelto: true };
}

/** Periodo de una tarjeta de credito, de cierre a cierre */
export type Ciclo = Periodo & { vence: string | null; abierto: boolean };
/** El periodo de esa tarjeta en el que cae `dia`, con los mismos dias que usa la web (porPagar). null si no es de credito o no tiene dia de cierre */
export function cicloDe(t: { Tipo: string; DiaCorte: number | null; DiaPago: number | null; /** Los leidos de sus estados de cuenta: el banco no siempre cierra el mismo dia */ Cierres?: CierreLeido[] }, dia: Date, ahora: Date): Ciclo | null {
  const corte = t.DiaCorte;
  if (t.Tipo !== 'C' || !corte) return null;
  const cierre = (m: number) => {
    const clave = toDateInputValue(new Date(dia.getFullYear(), m, 1)).slice(0, 7);
    const leido = t.Cierres?.find((c) => c.hasta.startsWith(clave));
    return leido ? parseDate(leido.hasta) : new Date(dia.getFullYear(), m, Math.min(corte, new Date(dia.getFullYear(), m + 1, 0).getDate()));
  };
  const suyo = masDias(dia, 0);
  const m = dia.getMonth() + (suyo > cierre(dia.getMonth()) ? 1 : 0);
  const [desde, hasta] = [masDias(cierre(m - 1), 1), cierre(m)];
  return { ...periodoDe(toDateInputValue(desde), toDateInputValue(hasta)), vence: t.DiaPago ? toDateInputValue(proximoDia(t.DiaPago, masDias(hasta, 1))) : null, abierto: hasta >= masDias(ahora, 0) };
}

/** El periodo de un boton ya enviado, con su nombre: "hoy" de ayer ya no es hoy */
export function periodoDe(desde: string, hasta: string): Periodo {
  const [a, b] = [parseDate(desde), parseDate(hasta)];
  const mes = MESES[a.getMonth()];
  if (desde === hasta) return { desde, hasta, nombre: `${a.getDate()} de ${mes.toLowerCase()}` };
  const entero = a.getDate() === 1 && +b === +new Date(a.getFullYear(), a.getMonth() + 1, 0);
  return { desde, hasta, nombre: entero ? `${mes[0]}${mes.slice(1).toLowerCase()} de ${a.getFullYear()}` : `Del ${a.getDate()}/${a.getMonth() + 1} al ${b.getDate()}/${b.getMonth() + 1}` };
}
export const enPeriodo = (fecha: string | Date, p: Periodo) => { const f = toDateInputValue(parseDate(fecha)); return f >= p.desde && f <= p.hasta; };

/** "hoy", "ayer", "28/12": la fecha sola. null si no lo es */
export function leerFecha(texto: string, ahora: Date): string | null {
  const t = texto.trim().replace(/^el /i, '');
  if (!/^(?:hoy|ayer|anteayer|antes de ayer|\d{1,2}\/\d{1,2}(?:\/(?:\d{4}|\d{2}))?)$/i.test(t)) return null;
  const a = leerAnotacion(`1 x ${t}`, [], ahora);
  return a && a !== 'dudoso' ? a.Fecha : null;
}

/** "yape", "con dorada": su Id; "efectivo": null. undefined si no nombra un medio */
export function medioEscrito(texto: string, medios: Medio[]): number | null | undefined {
  const t = texto.trim().replace(/^(?:con|por|en) /i, '');
  return /^efectivo$/i.test(t) ? null : (medioDe(t, medios) ?? undefined);
}

/** Varios en un mensaje: uno por linea, o con coma si cada parte se entiende sola. */
export function separar(texto: string, ahora: Date): { partes: string[]; dudoso?: boolean } {
  const lineas = texto.split(/[\n;]/).map((l) => l.replace(/^[\s•*-]+/, '').trim()).filter(Boolean);
  if (lineas.length !== 1) return { partes: lineas };
  const completas = (p: string[]) => p.length > 1 && p.every((x) => { const a = leerAnotacion(x, [], ahora); return a && a !== 'dudoso' && !!a.Descripcion; });
  const comas = lineas[0].split(/, +/);
  if (completas(comas)) return { partes: comas };
  const conY = lineas[0].split(/,? y /i);
  // "15 en almuerzo y 8 en taxi": cada monto dice en que
  if (completas(conY) && conY.slice(1).every((x) => /^(?:S\/ ?)?\d[\d.,]* (?:soles? )?(?:en|de) /i.test(x))) return { partes: conY };
  // "15 pan y 8 taxi" son dos; "cena 20 y 2 gaseosas", una: se pregunta
  return { partes: lineas, dudoso: completas(conY) };
}

const RELLENO = new RegExp(`^(?:PDF|ARCHIVO|DOCUMENTO|MANDAME|ENVIAME|PASAME|SOLO|CUANT[OA]S?|LLEVO|LLEVAMOS|VOY|VA|VAN|GAST(?:ADO|E|O|OS|AMOS)|INGRESOS?|HE|HEMOS|MIS?|REPORTES?|RESUMEN|DAME|VER|MUESTRA(?:ME)?|MOSTRAR|QUIERO|EN|CON|DE|DEL|AL?|EL|L[AO]S?|POR|FAVOR|EST[EA]|MES|SEMANA|PASAD[OA]|HOY|AYER|DIA|TOTAL|HASTA|DESDE|ME|SE|FUE|QUE|TENGO|RECIBI|DINERO|PLATA|SOLES|YA|Y|UN|UNA|MAS|AHORA|COMPRE|PAGUE|MOVIMIENTOS?|TARJETA|CIERRE|PERIODO|ANTERIOR|ULTIMO|ACTUAL|CREDITO|LUNES|MARTES|MIERCOLES|JUEVES|VIERNES|SABADO|DOMINGO|SEPTIEMBRE|${MESES.join('|')})$`);
/** De "¿cuánto gasté en taxi este mes?", lo que se busca: "TAXI". Vacio si pide todo */
export const temaDe = (texto: string) => plano(texto).replace(/ESTADO DE CUENTA/, ' ').split(/[^A-Z]+/).filter((p) => p && !RELLENO.test(p)).join(' ');
