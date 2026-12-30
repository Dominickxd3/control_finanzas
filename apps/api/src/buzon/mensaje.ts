import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import type { ParsedMail } from 'mailparser';

/* Que es un correo del buzon y de quien. Se decide solo con lo que agrega el servidor que lo recibio, no con lo que el correo dice de si mismo. */

export type Mensaje = { id: string; asunto: string; texto: string; destinos: string; autenticacion: string; fecha: Date;
  /** Quien lo envio; null si no es una sola direccion */ remitente: string | null; /** Correos enteros que trae adjuntos */ adjuntos: Buffer[]; /** Para autorizar el reenvio desde Gmail */ enlace: string | null };

const linea = (m: ParsedMail, nombre: string) => m.headerLines.filter((h) => h.key === nombre).map((h) => h.line.replace(/\s+/g, ' '));

/** Un espacio por etiqueta: mailparser junta las celdas de la tabla ("retiradoS/ 25.00") */
const textoDe = (html: string) =>
  html.replace(/<(style|script|head|title)\b[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' ')
    .replace(/&#(\d{1,6});/g, (_, n: string) => String.fromCodePoint(Number(n)))
    .replace(/&([a-z])(?:acute|tilde);/gi, '$1').replace(/&nbsp;/gi, ' ').replace(/&iquest;/gi, '¿').replace(/&amp;/gi, '&');

export function aMensaje(m: ParsedMail): Mensaje {
  return {
    id: createHash('sha256').update(m.messageId ?? `${m.date?.toISOString()}|${m.subject}`).digest('hex'),
    asunto: m.subject ?? '',
    texto: typeof m.html === 'string' ? textoDe(m.html) : (m.text ?? ''),
    destinos: ['delivered-to', 'x-forwarded-to', 'to'].flatMap((k) => linea(m, k)).join(' ').toLowerCase(),
    // La primera es la del servidor que recibe; las de abajo pudo escribirlas cualquiera
    autenticacion: linea(m, 'authentication-results')[0]?.toLowerCase() ?? '',
    fecha: m.date ?? new Date(),
    remitente: linea(m, 'from').length === 1 && m.from?.value.length === 1 ? (m.from.value[0].address?.toLowerCase() ?? null) : null,
    adjuntos: m.attachments.filter((a) => a.contentType === 'message/rfc822').map((a) => a.content),
    // "vf" confirma; el otro enlace del mismo correo ("uf") cancela
    enlace: /https:\/\/mail(?:-settings)?\.google\.com\/mail\/vf-[\w%.~-]+/.exec(m.text ?? '')?.[0] ?? null,
  };
}

/** El correo lo firmo de verdad ese dominio (o uno de sus subdominios) */
export function firmadoPor(autenticacion: string, dominio: string): boolean {
  const d = dominio.replaceAll('.', '\\.');
  return new RegExp(`dkim=pass[^;]*header\\.[id]=[^\\s;]*(?<![\\w-])${d}(?=[\\s;]|$)`).test(autenticacion)
    || new RegExp(`dmarc=pass[^;]*header\\.from=(?:[\\w-]+\\.)*${d}(?=[\\s;]|$)`).test(autenticacion);
}

const firma = (usuarioId: number, secreto: string) => createHmac('sha256', secreto).update(`buzon:${usuarioId}`).digest('hex').slice(0, 12);

/** Direccion propia de cada usuario dentro del mismo buzon: app+cf7-1a2b...@gmail.com */
export function direccionDe(usuarioId: number, buzon: string, secreto: string): string {
  const [nombre, dominio] = buzon.split('@');
  return `${nombre}+cf${usuarioId}-${firma(usuarioId, secreto)}@${dominio}`;
}

/** De quien es el correo, segun la direccion a la que llego. null si no es de nadie o si apunta a dos personas. */
export function duenoDe(destinos: string, buzon: string, secreto: string): number | null {
  const [nombre, dominio] = buzon.toLowerCase().split('@');
  const ids = new Set<number>();
  for (const [direccion, id, codigo] of destinos.matchAll(/[\w.-]+\+cf(\d{1,9})-([0-9a-f]{12})@[\w.-]+/g)) {
    if (direccion === `${nombre}+cf${id}-${codigo}@${dominio}` && timingSafeEqual(Buffer.from(codigo), Buffer.from(firma(Number(id), secreto)))) ids.add(Number(id));
  }
  return ids.size === 1 ? [...ids][0] : null;
}

/** Lo envio de verdad esa persona desde su correo */
export const enviadoPor = (m: Mensaje, email: string): boolean =>
  !!m.remitente && m.remitente === email.toLowerCase() && firmadoPor(m.autenticacion, m.remitente.split('@')[1]);

/** Solo si el correo es de verdad de Google */
export const enlaceDeReenvio = (m: Mensaje): string | null =>
  firmadoPor(m.autenticacion, 'google.com') ? m.enlace : null;
