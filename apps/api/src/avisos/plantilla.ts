import type { Aviso } from '@cf/shared';
import type { Correo } from './correo.service';

const COLOR: Record<Aviso['tono'], string> = { mal: '#b91c1c', alerta: '#92400e', neutro: '#5e5e5e', bien: '#137a3b' };
const PIE = 'Recibe este correo porque activó los avisos. Para dejar de recibirlos: Perfil > Avisos por correo.';

const escapar = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

function armar(asunto: string, saludo: string, bloques: { titulo: string; detalle: string; color: string }[], url: string) {
  const texto = [saludo, ...bloques.map((b) => `${b.titulo}\n${b.detalle}`), ...(url ? [url] : []), PIE].join('\n\n');
  const html = `<div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;color:#000;font-size:15px;line-height:1.5">
<p style="font-size:18px"><strong style="color:#0a2240">Finanzas<span style="color:#23871a">Don</span></strong></p>
<p>${escapar(saludo)}</p>
${bloques.map((b) => `<div style="border:1px solid #e2e2e2;border-left:4px solid ${b.color};border-radius:8px;padding:12px 16px;margin:0 0 10px"><strong style="color:${b.color}">${escapar(b.titulo)}</strong><br>${escapar(b.detalle).replaceAll('\n', '<br>')}</div>`).join('\n')}
${url ? `<p style="margin:20px 0"><a href="${escapar(url)}" style="background:#000;color:#fff;text-decoration:none;padding:12px 22px;border-radius:999px;display:inline-block">Ver mis notificaciones</a></p>` : ''}
<p style="color:#5e5e5e;font-size:12px">${escapar(PIE)}</p>
</div>`;
  return { asunto, texto, html };
}

export function correoDeAvisos(nombre: string, avisos: Aviso[], url = ''): Omit<Correo, 'para'> {
  const asunto = avisos.length === 1 ? avisos[0].titulo : `Tiene ${avisos.length} avisos nuevos`;
  return armar(asunto, `Hola, ${nombre}:`, avisos.map((a) => ({ titulo: a.titulo, detalle: a.detalle, color: COLOR[a.tono] })), url);
}

export function correoDeActivacion(nombre: string, url = ''): Omit<Correo, 'para'> {
  return armar('Avisos por correo activados', `Hola, ${nombre}:`, [
    { titulo: 'Los avisos por correo funcionan', detalle: 'Le escribiremos cuando haya algo nuevo: límite de gasto, pagos de tarjetas y metas.', color: COLOR.bien },
  ], url);
}
