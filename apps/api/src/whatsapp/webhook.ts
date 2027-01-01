import { createHmac, timingSafeEqual } from 'node:crypto';
export function firmaValida(raw: Buffer | undefined, firma: string | undefined, secreto: string): boolean {
  if (!raw || !secreto || typeof firma !== 'string' || !/^sha256=[a-f0-9]{64}$/i.test(firma)) return false;
  return timingSafeEqual(createHmac('sha256', secreto).update(raw).digest(), Buffer.from(firma.slice(7), 'hex'));
}
export const numeroValido = (s: unknown): s is string => typeof s === 'string' && /^[1-9]\d{7,14}$/.test(s);
export type Mensaje = { id: string; waId: string; fecha: number; texto: string | null };
/** Ignora estados de entrega, otras cuentas y números, y eventos que no son mensajes. */
export function mensajes(body: unknown, phoneId: string, businessId: string): Mensaje[] {
  const b = body as { object?: string; entry?: any[] } | null;
  if (b?.object !== 'whatsapp_business_account' || !Array.isArray(b.entry)) return [];
  const resultado: Mensaje[] = [];
  for (const e of b.entry) {
    if (e?.id !== businessId || !Array.isArray(e.changes)) continue;
    for (const c of e.changes) {
      const v = c?.value;
      if (c?.field !== 'messages' || v?.metadata?.phone_number_id !== phoneId || !Array.isArray(v.messages)) continue;
      for (const m of v.messages) {
        if (!numeroValido(m?.from) || typeof m.id !== 'string' || !/^wamid\.[\w+=/-]{1,248}$/.test(m.id) ||
          typeof m.timestamp !== 'string' || !/^\d{10}$/.test(m.timestamp)) continue;
        resultado.push({ id: m.id, waId: m.from, fecha: Number(m.timestamp) * 1000,
          texto: m.type === 'text' && typeof m.text?.body === 'string' ? m.text.body.slice(0, 4096) : null });
      }
    }
  }
  return resultado;
}
