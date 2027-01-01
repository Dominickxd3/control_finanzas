/* Avisos que el banco manda por correo: compras (gastos), Wardadito y pagos de tarjeta (no son gastos). */
import { unirAnotados, type MovimientoInterno, type PagoAnotado } from "./conciliacion.js";
import { leerHora } from "./formato.js";

/** `Cuenta` y `Tarjeta`: ultimos digitos, tal como los muestra el correo (3 o 4). En un consumo, `Detalle` es el comercio */
type Datos = { Fecha: string; /** "13:20", si el correo la trae */ Hora?: string | null; Monto: number; Detalle: string | null };
export type AvisoInterno = Datos & { tipo: MovimientoInterno["tipo"]; Cuenta: string; Tarjeta: string | null };
export type AvisoBanco = AvisoInterno | (Datos & { tipo: "consumo"; Cuenta: null; Tarjeta: string }) | /** Yapeo o pago con QR desde la cuenta; `Detalle` es a quien */ (Datos & { tipo: "envio"; Cuenta: string; Tarjeta: null }) | (Datos & { tipo: "envio"; Cuenta: null; Tarjeta: typeof YAPE });

const MESES = ["ENERO", "FEBRERO", "MARZO", "ABRIL", "MAYO", "JUNIO", "JULIO", "AGOSTO", "SE(?:P)?TIEMBRE", "OCTUBRE", "NOVIEMBRE", "DICIEMBRE"];
const dos = (n: number | string) => String(n).padStart(2, "0");

function fechaDe(t: string): string | null {
  const f = /FECHA Y HORA:? (?:(\d{1,2})\/(\d{1,2})\/(\d{4})|(\d{1,2}) DE ([A-Z]+) DE (\d{4}))/.exec(t);
  if (!f) return null;
  if (f[1]) return Number(f[2]) >= 1 && Number(f[2]) <= 12 ? `${f[3]}-${dos(f[2])}-${dos(f[1])}` : null;
  const mes = MESES.findIndex((m) => new RegExp(`^${m}$`).test(f[5]));
  return mes < 0 ? null : `${f[6]}-${dos(mes + 1)}-${dos(f[4])}`;
}

const conHora = (leer: (texto: string) => AvisoBanco | null) => (texto: string): AvisoBanco | null => {
  const aviso = leer(texto);
  const Hora = aviso && leerHora(/FECHA Y HORA(.{0,60})/i.exec(texto.replace(/\s+/g, " "))?.[1] ?? "");
  return Hora ? { ...aviso, Hora } : aviso;
};

/** null si no es un aviso conocido o le falta un dato: nunca se completa adivinando. */
export const leerAvisoBcp = conHora((texto) => {
  const t = texto.normalize("NFD").replace(/\p{M}/gu, "").toUpperCase().replace(/\s+/g, " ");
  const Fecha = fechaDe(t);
  const monto = /(?:TOTAL|MONTO)(?: [A-Z]+){1,2}:? S\/ ?((?:\d{1,3}(?:,\d{3})+|\d+)\.\d{2})(?!\d)/.exec(t);
  const Monto = monto ? Number(monto[1].replaceAll(",", "")) : 0;
  if (!Fecha || !Monto) return null;
  const consumo = /OPERACION REALIZADA:? CONSUMO TARJETA DE (?:CREDITO|DEBITO) .{0,80}?NUMERO DE TARJETA DE (?:CREDITO|DEBITO):? \*+ ?(\d{4})(?!\d) EMPRESA:? (.{1,120}?) NUMERO DE OPERACION/.exec(t);
  if (consumo) return { tipo: "consumo", Fecha, Monto, Cuenta: null, Tarjeta: consumo[1], Detalle: consumo[2].trim() };
  const NUMERO = String.raw`\*+ ?(\d{3,4})(?!\d)`;
  const envio = new RegExp(`OPERACION REALIZADA:? (?:[A-Z]{1,20} A CELULAR|PAGO CON QR) .{0,80}?ENVIADO A:? ([^*]{2,100}?) (?:\\*[*\\d ]{0,20} )?DESTINO:? [^*]{1,40}? DESDE:? [^*]{1,60}${NUMERO}`).exec(t);
  if (envio) return { tipo: "envio", Fecha, Monto, Cuenta: envio[2], Tarjeta: null, Detalle: envio[1].trim() };
  const saca = new RegExp(`ORIGEN:? WARDADITO ([^*]{0,100}?) ?DESTINO:? [^*]{1,60}${NUMERO}`).exec(t);
  if (saca) return { tipo: "saca", Fecha, Monto, Cuenta: saca[2], Tarjeta: null, Detalle: saca[1].trim() || null };
  const guarda = new RegExp(`ORIGEN:? [^*]{1,60}${NUMERO} DESTINO:? WARDADITO ([^*?¿]{0,60})`).exec(t);
  if (guarda) return { tipo: "guarda", Fecha, Monto, Cuenta: guarda[1], Tarjeta: null, Detalle: null };
  const pago = new RegExp(`OPERACION REALIZADA:? PAGO.{0,80}?PAGADO A:? ([^*]{0,60}?(?:VISA|MASTERCARD|AMEX|AMERICAN EXPRESS|TARJETA)[^*]{0,60}?) ?\\*+ ?(\\d{4})(?!\\d)(?: TIPO DE PAGO [A-Z ]{1,40}?)?.{0,20}?DESDE:? [^*]{1,60}${NUMERO}`).exec(t);
  return pago ? { tipo: "tarjeta", Fecha, Monto, Cuenta: pago[3], Tarjeta: pago[2], Detalle: pago[1].trim() } : null;
});

/** Lo que ocupa el lugar del numero de tarjeta en lo pagado con Yape */
export const YAPE = "YAPE";

/** El aviso que manda Yape por cada yapeo que hace la persona. No avisa los que recibe. */
export const leerAvisoYape = conHora((texto) => {
  const t = texto.normalize("NFD").replace(/\p{M}/gu, "").toUpperCase().replace(/\s+/g, " ");
  const monto = /MONTO DE (?:TU )?YAPEO\*?:? S\/ ?((?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,2})?)(?![\d.,]*\d)/.exec(t);
  const f = /FECHA Y HORA(?: DE LA OPERACION)?:? (\d{1,2}) (?:DE )?([A-Z]{3,10})\.? (?:DE |DEL )?(\d{4})(?!\d)/.exec(t);
  const nombre = /NOMBRE DEL BENEFICIARIO:? (.{2,100}?) N\S{0,2} ?DE OPERACION/.exec(t);
  const mes = f ? MESES.findIndex((m) => new RegExp(`^${m}$`).test(f[2]) || m.replace("(?:P)?", "").startsWith(f[2])) : -1;
  const Monto = monto ? Number(monto[1].replaceAll(",", "")) : 0;
  if (!f || mes < 0 || !Monto || !nombre) return null;
  return { tipo: "envio", Fecha: `${f[3]}-${dos(mes + 1)}-${dos(f[1])}`, Monto, Cuenta: null, Tarjeta: YAPE, Detalle: nombre[1].replace(/\*+$/, "").trim() };
});

/** La billetera Yape de la persona; con dos no se adivina cual */
export const billeteraYape = <T extends { Tipo: string; Banco?: string | null }>(tarjetas: T[]) => {
  const suyas = tarjetas.filter((t) => t.Tipo === "B" && /^\s*yape\s*$/i.test(t.Banco ?? ""));
  return suyas.length === 1 ? suyas[0] : undefined;
};

/**
 * Un envio de dinero y un gasto ya anotado por el mismo monto que NO son el mismo: es de otra persona, o de la misma otro dia.
 * Yape recorta el nombre ("ELENA QUI"). Si lo anotado no parece un nombre ("almuerzo"), puede ser ese.
 */
export function esOtroEnvio(envio: { Descripcion: string; Fecha: string }, anotado: { Descripcion?: string | null; Fecha: string }): boolean {
  const PREFIJO = /^\s*(?:PLIN|YAPE|BIM) ?- ?/i;
  const palabras = (s: string) => s.replace(PREFIJO, "").normalize("NFD").replace(/\p{M}/gu, "").toUpperCase().replace(/[^A-Z]+/g, " ").trim().split(" ");
  const texto = anotado.Descripcion ?? "";
  const [suyo, otro] = [palabras(envio.Descripcion), palabras(texto)];
  const mismo = suyo.join(" ") === otro.join(" ") || (otro.length > 1 && suyo[0] === otro[0] && suyo.slice(1).some((p) => p.startsWith(otro.at(-1)!) || otro.at(-1)!.startsWith(p)));
  // "PLIN-ROSA PRUE" es del estado de cuenta, que puede traer la fecha en que se proceso
  if (mismo) return !/^PLIN-\S/i.test(texto) && envio.Fecha.slice(0, 10) !== anotado.Fecha.slice(0, 10);
  return PREFIJO.test(texto) || (otro.length === 2 && otro[1].length === 3);
}

/** El banco escribe la misma cuenta con 3 digitos en un aviso y con 4 en otro */
export const mismaCuenta = (a: string, b: string) => a.length >= 3 && b.length >= 3 && (a.endsWith(b) || b.endsWith(a));

type Tarjeta = { Id: number; Tipo: string; Ultimos4?: string | null; NumerosAnteriores?: string[] | null; Cuentas?: string[] | null };
export const tarjetaDeCuenta = <T extends Tarjeta>(cuenta: string, tarjetas: T[]) => {
  const suyas = tarjetas.filter((t) => t.Tipo === "D" && t.Cuentas?.some((c) => mismaCuenta(c, cuenta)));
  return suyas.length === 1 ? suyas[0] : undefined;
};

/** La tarjeta de ese numero, aunque sea el de una que ya cambio */
export const tarjetaDeNumero = <T extends Tarjeta>(numero: string, tarjetas: T[]) => tarjetas.find((t) => t.Tipo !== "B" && (t.Ultimos4 === numero || t.NumerosAnteriores?.includes(numero)));

const INTERNOS = { S: "saca", G: "guarda", T: "tarjeta" } as const;
/** Lo que ya se sabia (`guardados`) con los avisos del correo y lo que anoto la persona, sin repetir. */
export function internosDelBuzon(guardados: Record<number, MovimientoInterno[]>, avisos: (Datos & { Tipo: keyof typeof INTERNOS | "C"; Cuenta: string | null; Tarjeta: string | null })[], anotados: PagoAnotado[], tarjetas: Tarjeta[]): Record<number, MovimientoInterno[]> {
  const suyos = avisos.flatMap(({ Tipo, Cuenta, ...a }) => (Tipo !== "C" && Cuenta ? [{ ...a, Cuenta, tipo: INTERNOS[Tipo] }] : []));
  return unirAnotados(suyos.length ? unirCorreos(guardados, suyos, tarjetas) : guardados, anotados);
}

const DIAS = 2;
/**
 * Suma los avisos del correo a lo leido de los estados de cuenta (`internos`, por tarjeta de debito), sin repetir lo que ya salio en el PDF.
 * Lo que no se sabe de que cuenta es queda en la clave 0, para que el pago igual cuente en la tarjeta pagada.
 */
export function unirCorreos(internos: Record<number, MovimientoInterno[]>, avisos: AvisoInterno[], tarjetas: Tarjeta[]): Record<number, MovimientoInterno[]> {
  const unidos: Record<number, MovimientoInterno[]> = Object.fromEntries(Object.entries(internos).map(([id, l]) => [id, [...l]]));
  const usados = new Set<MovimientoInterno>();
  for (const a of avisos) {
    const id = tarjetaDeCuenta(a.Cuenta, tarjetas)?.Id ?? 0;
    const pagada = a.Tarjeta ? tarjetaDeNumero(a.Tarjeta, tarjetas)?.Id : undefined;
    const lista = (unidos[id] ??= []);
    const i = lista.findIndex((m) => !usados.has(m) && !m.porCorreo && m.tipo === a.tipo && m.Monto === a.Monto && Math.abs(Date.parse(m.Fecha) - Date.parse(a.Fecha)) <= DIAS * 86_400_000);
    if (i < 0) lista.push({ Fecha: a.Fecha, Monto: a.Monto, tipo: a.tipo, porCorreo: true, ...(a.Hora ? { Hora: a.Hora } : {}), ...(pagada ? { tarjetaId: pagada } : {}) });
    else {
      // El PDF no dice que tarjeta se pago; el correo si
      if (pagada) lista[i] = { ...lista[i], tarjetaId: pagada, porCorreo: true };
      if (a.Hora && lista[i].Fecha === a.Fecha) lista[i] = { ...lista[i], Hora: a.Hora };
      usados.add(lista[i]);
    }
  }
  return unidos;
}
