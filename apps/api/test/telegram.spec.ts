/* Bot de Telegram: mensajes inventados, sin conectarse a Telegram ni a la base. */
import 'reflect-metadata';
import { NotFoundException } from '@nestjs/common';
import { describe, expect, it, vi, onTestFinished } from 'vitest';
import { conBilleteras, mismoPago, porPagar, toDateInputValue } from '@cf/shared';
import { cicloDe, leerAnotacion, leerFecha, leerPago, leerPeriodo, separar } from '../src/telegram/mensajes';
import { ErrorTelegram } from '../src/telegram/telegram.api';
import { iconoDe, TelegramService } from '../src/telegram/telegram.service';

const ahora = new Date(2026, 11, 31, 13, 20);
const medios = [{ Id: 1, Banco: 'BCP', Alias: 'Clasica', Ultimos4: '1111' }, { Id: 2, Banco: 'BCP', Alias: 'Dorada', Ultimos4: '2222' }, { Id: 3, Banco: 'Yape', Alias: 'Personal', Ultimos4: null }];
const leer = (t: string) => leerAnotacion(t, medios, ahora);

describe('lo que se escribe al bot', () => {
  it('entiende el monto, el dia y con que se pago', () => {
    expect(leer('15.50 almuerzo')).toEqual({ Monto: 15.5, ingreso: false, Descripcion: 'almuerzo', Fecha: '2026-12-31', esHoy: true, TarjetaId: null });
    expect(leer('almuerzo S/ 15,50')).toMatchObject({ Monto: 15.5, Descripcion: 'almuerzo' });
    expect(leer('Gasté 8 soles en taxi ayer con yape')).toMatchObject({ Monto: 8, Descripcion: 'taxi', Fecha: '2026-12-30', esHoy: false, TarjetaId: 3 });
    expect(leer('1,250.00 laptop 28/12 con dorada')).toMatchObject({ Monto: 1250, Descripcion: 'laptop', Fecha: '2026-12-28', TarjetaId: 2 });
    expect(leer('5 pan con 1111')).toMatchObject({ Monto: 5, Descripcion: 'pan', TarjetaId: 1 });
    expect(leer('cena 20 con Juan')).toMatchObject({ Monto: 20, Descripcion: 'cena con Juan', TarjetaId: null });
    expect(leer('10 regalo con bcp')).toMatchObject({ TarjetaId: null }); // hay dos
    expect(leer('+200 venta')).toMatchObject({ Monto: 200, ingreso: true, Descripcion: 'venta' });
    expect(leer('2 panes 5.00')).toMatchObject({ Monto: 5, Descripcion: '2 panes' });
  });
  it('entiende como se habla', () => {
    expect(leer('gasté 15 en almuerzo')).toMatchObject({ Monto: 15, ingreso: false, Descripcion: 'almuerzo' });
    expect(leer('ayer pagué 8 de taxi con yape')).toMatchObject({ Monto: 8, Descripcion: 'taxi', Fecha: '2026-12-30', TarjetaId: 3 });
    expect(leer('recibí 200 de una venta')).toMatchObject({ Monto: 200, ingreso: true, Descripcion: 'venta' });
    expect(leer('compré pan por 5')).toMatchObject({ Monto: 5, Descripcion: 'pan' });
    expect(separar('gasté 15 en almuerzo y 8 en taxi', ahora).partes).toEqual(['gasté 15 en almuerzo', '8 en taxi']);
  });
  it.each<[string, object]>([
    ['Ayer gasté 20 en taxi con yape', { Monto: 20, Descripcion: 'taxi', Fecha: '2026-12-30', TarjetaId: 3 }],
    ['gasté 20 soles en taxi con la dorada', { Monto: 20, Descripcion: 'taxi', TarjetaId: 2 }],
    ['pagué 30 de luz con mi tarjeta 1111', { Monto: 30, Descripcion: 'luz', TarjetaId: 1 }],
    ['gasté quince soles en almuerzo', { Monto: 15, Descripcion: 'almuerzo' }],
    ['treinta y cinco en gasolina', { Monto: 35, Descripcion: 'gasolina' }],
    ['10 lucas en pasajes', { Monto: 10, Descripcion: 'pasajes' }],
    ['15 almuerzo en efectivo', { Monto: 15, Descripcion: 'almuerzo', efectivo: true, TarjetaId: null }],
    ['el lunes gasté 12 en pan', { Monto: 12, Descripcion: 'pan', Fecha: '2026-12-28' }],
    ['el jueves 12 pan', { Fecha: '2026-12-24' }], // hoy es jueves: para hoy se dice hoy
    ['gasté 12 en pan el 24 de diciembre', { Monto: 12, Descripcion: 'pan', Fecha: '2026-12-24' }],
    ['Gasté 15.50 en almuerzo.', { Monto: 15.5, Descripcion: 'almuerzo' }],
    ['me pagaron 1,500 de sueldo', { Monto: 1500, ingreso: true, Descripcion: 'sueldo' }],
    ['S/.8 taxi', { Monto: 8, Descripcion: 'taxi' }],
    ['0.50 caramelo', { Monto: 0.5, Descripcion: 'caramelo' }],
  ])('«%s»', (texto, espera) => expect(leer(texto)).toMatchObject(espera));
  it('distingue pagar una tarjeta de pagar con una tarjeta', () => {
    const conTipo = medios.map((m) => ({ ...m, Tipo: m.Id === 1 ? 'D' : m.Id === 2 ? 'C' : 'B' }));
    const p = (t: string) => leerPago(t, conTipo, ahora);
    const hoy = '2026-12-31';
    expect(p('pagué la tarjeta')).toEqual({ Fecha: hoy });
    expect(p('Pagué mi tarjeta dorada')).toMatchObject({ TarjetaId: 2, Fecha: hoy });
    expect(p('pagué 200 de la dorada con clasica')).toEqual({ TarjetaId: 2, CuentaId: 1, Monto: 200, Fecha: hoy });
    expect(p('ayer pagué 1,250.50 a la tarjeta 2222')).toEqual({ TarjetaId: 2, Monto: 1250.5, Fecha: '2026-12-30' });
    expect(p('pagué la tarjeta 2222')).toEqual({ TarjetaId: 2, Fecha: hoy });
    expect(p('ya pagué 50 soles de la tarjeta')).toEqual({ Monto: 50, Fecha: hoy });
    expect(['pagué 30 de luz con la dorada', 'pagué 30 con la dorada', 'pagué 8 de taxi', 'pago de luz 30', 'cuándo pago la tarjeta', 'gasté 15 en almuerzo'].map(p)).toEqual([null, null, null, null, null, null]);
    expect(p('pagué la tarjeta el 31/02')).toBe('dudoso');
  });
  it('el periodo de una tarjeta es el mismo que calcula la web, todo el año y con cualquier dia', () => {
    for (const DiaCorte of [1, 5, 10, 15, 25, 28, 30, 31]) for (const DiaPago of [1, 5, 12, 20, 30, 31]) for (let d = 0; d < 430; d += 3) {
      const hoy = new Date(2026, 10, 20 + d);
      const t = { Id: 1, Tipo: 'C', DiaCorte, DiaPago };
      const web = porPagar(t, [], hoy)!;
      const abierto = web.siguiente ?? web.proximo;
      const igual = (c: ReturnType<typeof cicloDe>, p: typeof abierto) => [c!.desde, c!.hasta, c!.vence].join() === [p.desde, p.cierre, p.vence].map((f) => toDateInputValue(f)).join();
      const c = cicloDe(t, hoy, hoy)!;
      if (!igual(c, abierto) || !c.abierto) expect.fail(`cierre ${DiaCorte}, pago ${DiaPago}, ${toDateInputValue(hoy)}`);
      if (web.siguiente && !igual(cicloDe(t, new Date(web.proximo.cierre), hoy), web.proximo)) expect.fail(`anterior: cierre ${DiaCorte}, pago ${DiaPago}, ${toDateInputValue(hoy)}`);
    }
    expect(cicloDe({ Tipo: 'D', DiaCorte: 5, DiaPago: 5 }, ahora, ahora)).toBeNull();
    expect(cicloDe({ Tipo: 'C', DiaCorte: null, DiaPago: 5 }, ahora, ahora)).toBeNull();
  });
  it('no adivina', () => {
    expect([leer('2 panes 5'), leer('5 pan 31/02'), leer('0 pan')]).toEqual(['dudoso', 'dudoso', 'dudoso']);
    expect([leer('hola'), leer('gracias')]).toEqual([null, null]);
  });
  it('reconoce que reporte se pide, y no lo confunde con un gasto', () => {
    const p = (t: string) => leerPeriodo(t, ahora);
    expect(p('Hoy')).toMatchObject({ desde: '2026-12-31', hasta: '2026-12-31' });
    expect(p('¿Cuánto gasté esta semana?')).toMatchObject({ desde: '2026-12-28', hasta: '2026-12-31' });
    expect(p('Este mes')).toMatchObject({ desde: '2026-12-01', hasta: '2026-12-31', nombre: 'Diciembre de 2026' });
    expect(p('reporte de noviembre')).toMatchObject({ desde: '2026-11-01', hasta: '2026-11-30' });
    expect(p('reporte de septiembre 2025')).toMatchObject({ desde: '2025-09-01', hasta: '2025-09-30' });
    expect(p('gastos del 1/12 al 15/12')).toMatchObject({ desde: '2026-12-01', hasta: '2026-12-15' });
    expect([p('15.50 almuerzo'), p('gasté 20 en taxi'), p('8 taxi ayer'), p('hola')]).toEqual([null, null, null, null]);
  });
});

function montar() {
  const chats: { UsuarioId: number; ChatId: number }[] = [{ UsuarioId: 1, ChatId: 100 }, { UsuarioId: 2, ChatId: 200 }];
  const cats = [{ Id: 1, Nombre: 'Sueldo', Tipo: 'I' }, { Id: 5, Nombre: 'Alimentacion', Tipo: 'G' }, { Id: 12, Nombre: 'Otros gastos', Tipo: 'G' }];
  type T = Record<string, unknown> & { Id: number; UsuarioId: number };
  const filas: T[] = [{ Id: 50, UsuarioId: 2, Monto: 999, Fecha: new Date(2026, 11, 31), Descripcion: 'ajeno', CategoriaId: 5, categoria: cats[1] }];
  const suya = (u: number, id: number) => { const t = filas.find((f) => f.Id === id && f.UsuarioId === u); if (!t) throw new Error('no es suyo'); return t; };
  const cat = (id: number) => cats.find((c) => c.Id === id)!;
  const transacciones = {
    listar: async (u: number) => filas.filter((f) => f.UsuarioId === u),
    crear: vi.fn(async (UsuarioId: number, d: { CategoriaId: number; Fecha: string }) => { const t = { ...d, Id: 60 + filas.length, UsuarioId, Fecha: new Date(`${d.Fecha}T00:00:00`), categoria: cat(d.CategoriaId) }; filas.push(t as unknown as T); return t; }),
    actualizar: async (u: number, id: number, d: { CategoriaId?: number }) => Object.assign(suya(u, id), d, d.CategoriaId ? { categoria: cat(d.CategoriaId) } : {}),
    eliminar: vi.fn(async (u: number, id: number) => void filas.splice(filas.indexOf(suya(u, id)), 1)),
  };
  const enviados: { metodo: string; chat_id?: number; text?: string; reply_markup?: { inline_keyboard?: { callback_data: string }[][] } }[] = [];
  const api = { disponible: true, enviarPdf: async (chat_id: number, pdf: ArrayBuffer, nombre: string, caption: string) => { enviados.push({ metodo: 'sendDocument', chat_id, text: caption.replace(/<\/?b>/g, ''), pdf, nombre } as (typeof enviados)[0]); }, llamar: async (metodo: string, d: object) => { const e = { metodo, ...d } as (typeof enviados)[0]; enviados.push({ ...e, ...(e.text ? { text: e.text.replace(/<\/?b>/g, '') } : {}) }); return true; } };
  const quitar = (w: Partial<(typeof chats)[0]>) => { const i = chats.findIndex((c) => Object.entries(w).every(([k, v]) => c[k as 'ChatId'] === v)); if (i >= 0) chats.splice(i, 1); };
  const m = { delete: async (_e: unknown, ws: object[]) => ws.forEach(quitar), insert: async (_e: unknown, c: (typeof chats)[0]) => void chats.push(c) };
  const repo = { find: async () => [...chats], findOneBy: async (w: object) => chats.find((c) => Object.entries(w).every(([k, v]) => c[k as 'ChatId'] === v)) ?? null, delete: async (w: object) => quitar(w), manager: { transaction: (f: (x: typeof m) => unknown) => f(m) } };
  const plan: { Ingreso: number | null; Gasto: number | null } = { Ingreso: null, Gasto: null };
  const personas: Record<number, object> = { 1: { Id: 1, Nombre: 'Ana Demo', Estado: 'A' }, 2: { Id: 2, Nombre: 'Luis Demo', Estado: 'A', Bloqueados: 'transacciones' }, 3: { Id: 3, Nombre: 'Eva Demo', Estado: 'B' } };
  const pagos: { Id: number; UsuarioId: number; TarjetaId: number; CuentaId: number | null; Fecha: string; Monto: number }[] = [];
  const correos: object[] = [];
  const buzon = {
    estado: async (u: number) => ({ Pagos: pagos.filter((p) => p.UsuarioId === u), Movimientos: correos }),
    anotarPago: async (UsuarioId: number, d: { TarjetaId: number; Fecha: string; Monto: number; Otro?: boolean }) => { const previo = !d.Otro && pagos.find((x) => x.UsuarioId === UsuarioId && x.TarjetaId === d.TarjetaId && mismoPago(x, d)); if (previo) return { mensaje: '', Repetido: { Fecha: previo.Fecha, DelBanco: false } }; const p = { Id: 900 + pagos.length, UsuarioId, ...d } as (typeof pagos)[0]; pagos.push(p); return { mensaje: '', Id: p.Id }; },
    quitarPago: async (u: number, id: number) => { const i = pagos.findIndex((p) => p.Id === id && p.UsuarioId === u); if (i < 0) throw new NotFoundException('Pago no encontrado'); pagos.splice(i, 1); },
  };
  const ids = new Set<string>();
  const avisados = { existsBy: async (w: { UsuarioId: number; AvisoId: string }) => ids.has(`${w.UsuarioId}${w.AvisoId}`), insert: async (w: { UsuarioId: number; AvisoId: string }) => void ids.add(`${w.UsuarioId}${w.AvisoId}`), delete: async (w: { UsuarioId: number; AvisoId: string }) => void ids.delete(`${w.UsuarioId}${w.AvisoId}`) };
  const servicio = new TelegramService(...([repo, api, { findById: async (id: number) => personas[id] ?? null, planMensual: async () => plan }, transacciones, { listar: async (t?: string) => cats.filter((c) => !t || c.Tipo === t), obtener: async (id: number) => { const c = cat(id); if (!c) throw new NotFoundException('Categoria no encontrada'); return c; } }, { listar: async (u: number) => (u === 1 ? medios.map((x) => ({ ...x, Tipo: x.Id === 2 ? 'C' : 'D', DiaCorte: 25, DiaPago: 20 })) : []) }, { emitir: vi.fn() }, buzon, avisados, { listar: async () => ({ Disponible: true, Tarjetas: {} }) }] as unknown as ConstructorParameters<typeof TelegramService>));
  const escribir = async (id: number, text: string, type = 'private') => { await servicio.atender({ update_id: 1, message: { date: ahora.getTime() / 1000, text, chat: { id, type } } }); return enviados.at(-1)?.text; };
  const tocar = async (id: number, data: string) => { await servicio.atender({ update_id: 1, callback_query: { id: 'q', data, message: { message_id: 7, chat: { id, type: 'private' } } } }); return enviados.filter((e) => e.text).at(-1)?.text; };
  return { personas, api, plan, pagos, correos, servicio, chats, filas, enviados, transacciones, escribir, tocar };
}

describe('bot de Telegram', () => {
  it('registra, corrige y deshace, siempre en la cuenta de ese chat', async () => {
    const { filas, transacciones, escribir, tocar } = montar();
    expect(await escribir(100, '15.50 almuerzo con yape')).toMatch(/Gasto anotado\nS\/ 15\.50 · almuerzo\nAlimentacion · 31.*1:20 p\. m\. · 💳🟣 Yape Personal/);
    const { Id } = filas[1];
    expect(filas[1]).toMatchObject({ UsuarioId: 1, Monto: 15.5, CategoriaId: 5, TarjetaId: 3, Hora: '13:20' });
    expect(await tocar(100, `C:${Id}:12`)).toContain('Otros gastos');
    await tocar(100, `C:${Id}:1`); // un gasto no pasa a ingreso
    expect(filas[1].CategoriaId).toBe(12);
    for (const b of ['X:50', 'x:50', 'C:50:12', 'M:50', 'v:50']) expect(await tocar(100, b)).toBe('Ese movimiento ya no existe.'); // de otra persona
    expect(await tocar(100, `x:${Id}`)).toContain('¿Eliminar este movimiento?');
    expect(transacciones.eliminar).not.toHaveBeenCalled();
    expect(await tocar(100, `X:${Id}`)).toMatch(/Eliminado/);
    expect(await tocar(100, `X:${Id}`)).toBe('Ese movimiento ya no existe.');
    expect(await tocar(100, `T:${Id}:1`)).toBe('Ese movimiento ya no existe.');
    expect(transacciones.eliminar).toHaveBeenCalledTimes(1);
    expect(filas.map((f) => f.Id)).toEqual([50]);
  });
  it('si no dijo con que pago, lo pregunta con sus tarjetas', async () => {
    const { filas, enviados, escribir, tocar } = montar();
    expect(await escribir(100, '15.50 almuerzo')).toContain('¿Con qué pagó?');
    const { Id } = filas[1];
    expect(enviados.at(-1)!.reply_markup!.inline_keyboard!.flat().map((b) => b.callback_data)).toEqual([...[1, 2, 3, 0].map((t) => `T:${Id}:${t}`), `e:${Id}`, `x:${Id}`]);
    const r = await tocar(100, `T:${Id}:2`);
    expect(r).toContain('BCP Dorada •• 2222');
    expect(r).not.toContain('¿Con qué pagó?');
    expect(filas[1].TarjetaId).toBe(2);
    expect(await escribir(100, 'Mis tarjetas')).toMatch(/💳🟠 BCP Clasica •• 1111 · Débito\nGastado este mes: S\/ 0\.00\n\n💳🟡 BCP Dorada •• 2222 · Crédito\nGastado en su periodo actual: S\/ 15\.50\nPróximo cierre: 25.*2027\nPróximo día de pago: 20.*2027/);
    expect(await escribir(100, '¿Qué tarjetas tengo?')).toContain('Sus tarjetas');
    await tocar(100, `T:${Id}:0`);
    expect(filas[1].TarjetaId).toBeNull();
    expect(await escribir(100, '5 pan con yape')).not.toContain('¿Con qué pagó?');
  });
  it('varios en un mensaje: cada uno aparte, y dice cual no entendio', async () => {
    const { filas, enviados, escribir } = montar();
    await escribir(100, '15 almuerzo\nhola\n8 taxi con yape');
    expect(filas.slice(1).map((f) => [f.Monto, f.Descripcion])).toEqual([[15, 'almuerzo'], [8, 'taxi']]);
    expect(enviados.some((e) => e.text?.startsWith('«hola»: no se registró'))).toBe(true);
    await escribir(100, '1,250.00 laptop, 3 pan');
    expect(filas).toHaveLength(5);
    expect(await escribir(100, '15 pan y 8 taxi')).toContain('líneas separadas');
    expect(await escribir(100, Array(21).fill('1 pan').join('\n'))).toContain('No se registró ninguno');
    expect(filas).toHaveLength(5);
  });
  it('si ese dia ya hay uno del mismo monto, pregunta antes de anotar', async () => {
    const { filas, enviados, escribir, tocar } = montar();
    const banco = (Id: number, Monto: number, Descripcion: string, TarjetaId: number, Hora: string) => filas.push({ Id, UsuarioId: 1, Fecha: new Date(2026, 11, 31), Hora, Monto, Descripcion, TarjetaId, CategoriaId: 12, categoria: { Id: 12, Nombre: 'Otros gastos', Tipo: 'G' } } as never);
    banco(400, 21.50, 'PERSONA DEMO', 1, '11:20');
    banco(402, 9, 'TIENDA DEMO', 1, '10:00');
    banco(401, 6, 'BODEGA DEMO', 2, '12:05');
    const botones = () => enviados.filter((e) => e.reply_markup).at(-1)!.reply_markup!.inline_keyboard!.flat().map((b) => b.callback_data);
    const n = filas.length;
    // Como paso: monto, categoria con boton, y el mismo ya habia llegado del banco
    await escribir(100, '21.50');
    expect(await tocar(100, 'k:5')).toMatch(/Ese día ya hay uno de S\/ 21\.50\n• PERSONA DEMO · .*BCP Clasica[^]*¿Es el mismo\? Todavía no anoté nada/);
    expect(filas).toHaveLength(n);
    const [si, no] = botones();
    expect(await tocar(100, si)).toMatch(/Es el mismo: no lo repetí\nS\/ 21\.50 · PERSONA DEMO\nAlimentacion/);
    expect(filas).toHaveLength(n);
    expect(filas.find((f) => f.Id === 400)).toMatchObject({ CategoriaId: 5, TarjetaId: 1 });
    expect(await tocar(100, no)).toContain('ya quedó atrás'); // otro toque no lo anota
    // Escrito: queda en que fue, sin perder a quien se pago
    await escribir(100, '6');
    expect(await escribir(100, 'compré un helado')).toContain('BODEGA DEMO');
    expect(await escribir(100, 'sí')).toContain('S/ 6.00 · BODEGA DEMO · helado');
    expect(filas).toHaveLength(n);
    // Es otro
    expect(await escribir(100, '6 pan')).toContain('¿Es el mismo?');
    expect(await escribir(100, 'no')).toMatch(/Gasto anotado\nS\/ 6\.00 · pan/);
    expect(filas).toHaveLength(n + 1);
    // Si dejo la pregunta y anoto otra cosa, el boton sigue sirviendo
    await escribir(100, '21.50 cena');
    const despues = botones()[1];
    await escribir(100, '3 chicle con yape');
    expect(await tocar(100, despues)).toContain('S/ 21.50 · cena');
    expect(filas).toHaveLength(n + 3);
    // Otro dia, u otra tarjeta dicha: no pregunta
    expect(await escribir(100, '6 pan ayer con yape')).toContain('Gasto anotado');
    expect(await escribir(100, '9 zapatos con dorada')).toContain('Gasto anotado');
    // Varios juntos: ese no se anota y lo dice
    const antes = filas.length;
    await escribir(100, '6 galletas\n7 agua');
    expect(filas).toHaveLength(antes + 1);
    expect(enviados.some((e) => e.text?.includes('«6 galletas»') && e.text.includes('Ya hay uno'))).toBe(true);
  });
  it('se le puede responder escribiendo', async () => {
    const { filas, escribir } = montar();
    expect(await escribir(100, '15.50')).toContain('¿En qué fue?');
    expect(await escribir(100, 'almuerzo')).toContain('¿Con qué pagó?');
    await escribir(100, 'con dorada');
    expect(filas[1]).toMatchObject({ Monto: 15.5, Descripcion: 'almuerzo', TarjetaId: 2 });
    await escribir(100, '4 pan');
    await escribir(100, '6 taxi'); // sin responder la pregunta anterior
    expect(filas).toHaveLength(4);
    expect(await escribir(100, 'gracias')).toContain('A usted');
    expect(await escribir(100, 'xyz')).toContain('No le entendí');
  });
  it('lo guia paso a paso con los botones', async () => {
    const { filas, enviados, escribir, tocar } = montar();
    expect(await escribir(100, '➕ Anotar gasto')).toContain('¿Cuánto gastó?');
    expect(await escribir(100, 'no se')).toContain('solo el número');
    expect(await escribir(100, '15.50')).toContain('¿En qué fue?');
    expect(enviados.at(-1)!.reply_markup!.inline_keyboard!.flat().map((b) => b.callback_data)).toEqual(['k:5', 'k:12']);
    expect(await tocar(100, 'k:5')).toMatch(/S\/ 15\.50 · Alimentacion[^]*Gastado ese día: S\/ 15\.50[^]*¿Con qué pagó\?/);
    expect(filas[1]).toMatchObject({ Monto: 15.5, CategoriaId: 5, Hora: '13:20' });
    await tocar(100, 'k:5'); // otra vez: no lo repite
    expect(filas).toHaveLength(2);
    await escribir(100, '💰 Anotar ingreso');
    await escribir(100, '200');
    await escribir(100, 'venta');
    expect(filas[2]).toMatchObject({ Monto: 200, CategoriaId: 1, Descripcion: 'venta' });
    expect(await escribir(100, '📊 Ver mis gastos')).toContain('¿De cuándo');
    expect(await tocar(100, 'r:2')).toContain('📊');
    expect(await escribir(100, 'Hola')).toContain('gasté 15 en almuerzo');
    expect(await escribir(100, '¿Cuánto gasté en noviembre?')).toContain('Noviembre de 2026');
  });
  it('contesta preguntas por tema, tarjeta y lo que queda', async () => {
    const { plan, escribir } = montar();
    await escribir(100, 'gasté 15 en almuerzo con yape');
    await escribir(100, 'gasté 8 en taxi en efectivo');
    await escribir(100, 'gasté 5 en taxi con dorada');
    const casos: [string, string, string][] = [
      ['¿Cuánto llevo gastado en comida?', 'Alimentacion', '15.00'], ['¿cuánto gasté en taxi este mes?', '«taxi»', '13.00'],
      ['cuanto gasté con yape', 'Yape Personal', '15.00'], ['¿en qué gasté más?', 'Diciembre', '28.00'], ['¿Qué gasté hoy?', 'Hoy', '28.00'],
      ['¿cuánto gasté el 31 de diciembre?', 'El 31 de diciembre', '28.00'],
    ];
    for (const [pregunta, titulo, total] of casos) {
      const r = await escribir(100, pregunta);
      expect(r, pregunta).toContain(titulo);
      expect(r, pregunta).toContain(`Gastó: S/ ${total}`);
    }
    expect(await escribir(100, '¿cuánto gasté en avión?')).toContain('No encontré nada');
    expect(await escribir(100, '¿Cuánto me queda?')).toContain('ponga su límite');
    plan.Gasto = 100;
    expect(await escribir(100, '¿Cuánto puedo gastar?')).toContain('Le quedan S/ 72.00');
    plan.Gasto = 20;
    expect(await escribir(100, 'cuanto me queda')).toContain('pasó su límite por S/ 8.00');
    expect(await escribir(100, '¿cuánto debo?')).toContain('Wallet');
    expect(await escribir(100, 'me equivoqué')).toContain('¿Cuál quiere corregir?');
  });
  it('reporte de cada tarjeta, escrito y en PDF, una tras otra', async () => {
    vi.useFakeTimers({ now: ahora, toFake: ['Date'] }); // los botones usan la fecha de hoy
    onTestFinished(() => void vi.useRealTimers());
    const { enviados, escribir, tocar } = montar();
    await escribir(100, 'gasté 15 en almuerzo con yape');
    await escribir(100, 'gasté 8 en taxi con dorada');
    await escribir(100, 'recibí 100 de una venta');
    const botones = () => enviados.filter((e) => e.reply_markup).at(-1)!.reply_markup!.inline_keyboard!.flat() as { text: string; callback_data: string }[];
    expect(await escribir(100, 'reporte de yape')).toMatch(/Yape Personal[^]*Gastó: S\/ 15\.00[^]*Movimientos\n• .*almuerzo/);
    const siguiente = botones().find((b) => b.text.startsWith('➡️'))!;
    expect(siguiente.text).toContain('Clasica');
    expect(await tocar(100, siguiente.callback_data)).toContain('No hay movimientos');
    expect(await tocar(100, botones().find((b) => b.text.startsWith('➡️'))!.callback_data)).toMatch(/Dorada[^]*S\/ 8\.00/);
    await tocar(100, botones().find((b) => b.text === '📄 PDF')!.callback_data);
    const doc = enviados.filter((e) => e.metodo === 'sendDocument').at(-1) as unknown as { metodo: string; pdf: ArrayBuffer; nombre: string; text: string };
    expect(doc).toMatchObject({ metodo: 'sendDocument', nombre: 'finanzas_2026-12-26_a_2027-01-25.pdf' });
    expect(doc.text).toMatch(/Dorada[^]*S\/ 8\.00/);
    expect(Buffer.from(doc.pdf).subarray(0, 5).toString()).toBe('%PDF-');
    expect(await escribir(100, 'mándame el reporte de diciembre en PDF')).toMatch(/Gastó: S\/ 23\.00\n💰 Recibió: S\/ 100\.00/);
    if (process.env.PDF_MUESTRA) (await import('node:fs')).writeFileSync(process.env.PDF_MUESTRA, Buffer.from((enviados.at(-1) as unknown as { pdf: ArrayBuffer }).pdf));
    expect(await escribir(100, 'reporte de noviembre en pdf')).toContain('No hay movimientos para poner');
    expect(await escribir(100, 'reporte por tarjeta')).toContain('¿De cuál');
    expect(botones().map((b) => b.text)).toEqual(['💳🟠 BCP Clasica •• 1111 · S/ 0.00', '💳🟡 BCP Dorada •• 2222 · S/ 8.00', '💳🟣 Yape Personal · S/ 15.00', '💵 Efectivo · S/ 0.00']);
  });
  it('pago de tarjeta: pregunta lo que falta y lo guarda como pago, no como gasto', async () => {
    const { pagos, filas, escribir, tocar } = montar();
    expect(await escribir(100, '✅ Pagué mi tarjeta')).toContain('¿Cuánto pagó?'); // solo tiene una de credito
    expect(await escribir(100, '200')).toContain('¿De qué cuenta salió?');
    expect(await tocar(100, 'g:c:1')).toMatch(/Pago de tarjeta anotado\nS\/ 200\.00 · 💳🟡 BCP Dorada[^]*desde 💳🟠 BCP Clasica/);
    expect(pagos).toEqual([expect.objectContaining({ UsuarioId: 1, TarjetaId: 2, CuentaId: 1, Monto: 200, Fecha: '2026-12-31' })]);
    expect(await tocar(100, 'g:c:1')).toContain('quedó atrás'); // tocar otra vez no lo repite
    // Dicho otra vez no se repite: pregunta, por boton o escrito
    for (const mismo of ['sí', 'es el mismo']) {
      expect(await escribir(100, 'pagué 200 de la dorada con clasica')).toMatch(/ya está anotado[^]*Todavía no anoté nada/);
      expect(await escribir(100, mismo)).toContain('no lo repetí');
    }
    await escribir(100, 'pagué 200 de la dorada con clasica');
    expect(await tocar(100, 'g:i:0')).toContain('no lo repetí');
    expect(pagos).toHaveLength(1);
    await escribir(100, 'pagué 200 de la dorada con clasica');
    expect(await tocar(100, 'g:o:0')).toContain('Pago de tarjeta anotado');
    expect(await tocar(100, 'g:o:0')).toContain('quedó atrás');
    expect(pagos).toHaveLength(2);
    expect(await escribir(100, 'pagué 30 de luz con la dorada')).toContain('Gasto anotado');
    expect(filas).toHaveLength(2);
    expect(await tocar(100, 'g:x:901')).toContain('¿Eliminar este pago?');
    expect(pagos).toHaveLength(2);
    expect(await tocar(100, 'g:X:901')).toContain('Pago eliminado');
    expect(await tocar(100, 'g:X:901')).toContain('Pago no encontrado');
    expect(pagos).toHaveLength(1);
  });
  it('avisa del pago a los 7, 3 y 1 dias y el mismo dia, una vez, y calla si ya se pago', async () => {
    const { servicio, enviados, pagos, correos } = montar();
    const dia = async (d: number, h = 9) => { const n = enviados.length; await servicio.revisar(new Date(2027, 0, d, h)); return enviados.slice(n).filter((e) => e.chat_id === 100).map((e) => e.text); };
    expect(await dia(5)).toEqual([]);
    expect(await dia(13)).toEqual([expect.stringContaining('Próximos pagos')]);
    expect(await dia(13, 10)).toEqual([]);
    expect(await dia(17, 7)).toEqual([]); // de madrugada no
    expect(await dia(17)).toEqual([expect.stringMatching(/vence en 3 días[^]*2222/)]);
    expect(enviados.at(-1)!.reply_markup!.inline_keyboard!.flat()[0].callback_data).toBe('g:t:2');
    expect(await dia(18)).toEqual([]); // entre avisos no insiste
    expect(await dia(19)).toEqual([expect.stringContaining('vence mañana')]);
    expect(await dia(20)).toEqual([expect.stringContaining('vence hoy')]);
    pagos.push({ Id: 1, UsuarioId: 1, TarjetaId: 2, CuentaId: null, Fecha: '2027-02-15', Monto: 10 });
    const feb = async (d: number) => { const n = enviados.length; await servicio.revisar(new Date(2027, 1, d, 9)); return enviados.slice(n).filter((e) => e.chat_id === 100).length; };
    expect([await feb(17), await feb(20)]).toEqual([0, 0]);
    pagos.length = 0;
    correos.push({ Tipo: 'T', Fecha: '2027-02-14', Monto: 10, Cuenta: '5011', Tarjeta: '2222', Detalle: 'VISA ORO' }); // lo dijo el correo del banco
    expect(await feb(20)).toBe(0);
  });
  it('pago a medias: avisa lo que falta, sin sumar dos veces el que anoto y el que aviso el banco', async () => {
    const { servicio, enviados, pagos, correos, transacciones } = montar();
    await transacciones.crear(1, { CategoriaId: 5, Monto: 900, Fecha: '2027-01-10', TarjetaId: 2 } as never);
    pagos.push({ Id: 1, UsuarioId: 1, TarjetaId: 2, CuentaId: null, Fecha: '2027-02-10', Monto: 450 });
    correos.push({ Tipo: 'T', Fecha: '2027-02-10', Monto: 450, Cuenta: '5011', Tarjeta: '2222', Detalle: 'VISA ORO' });
    await servicio.revisar(new Date(2027, 1, 17, 9));
    expect(enviados.at(-1)!.text).toMatch(/vence en 3 días[^]*450\.00/);
    correos.push({ Tipo: 'T', Fecha: '2027-02-15', Monto: 450, Cuenta: '5011', Tarjeta: '2222', Detalle: 'VISA ORO' }); // el resto
    const n = enviados.length;
    await servicio.revisar(new Date(2027, 1, 19, 9));
    expect(enviados.slice(n).filter((e) => e.chat_id === 100)).toEqual([]);
  });
  it('«era 18» despues de un pago no cambia el gasto anterior', async () => {
    const { filas, escribir } = montar();
    await escribir(100, 'gasté 15 en almuerzo con yape');
    await escribir(100, 'pagué 200 de la dorada con clasica');
    expect(await escribir(100, 'era 300')).toContain('Lo último que anotó fue un pago de tarjeta');
    expect(filas.at(-1)).toMatchObject({ Monto: 15 });
    await escribir(100, 'gasté 8 en taxi con yape');
    await escribir(100, 'era 9');
    expect(filas.at(-1)).toMatchObject({ Monto: 9 });
  });
  it('pasada la medianoche reconoce el gasto de hace un rato', async () => {
    const { filas, enviados, servicio, transacciones } = montar();
    const a = async (...hora: [number, number]) => { const f = new Date(2026, 11, 31, ...hora); vi.setSystemTime(f); await servicio.atender({ update_id: 1, message: { date: +f / 1000, text: 'gasté 20 en taxi con yape', chat: { id: 100, type: 'private' } } }); return enviados.at(-1)?.text; };
    await transacciones.crear(1, { CategoriaId: 5, Monto: 20, Fecha: '2026-12-30', Hora: '23:50', Descripcion: 'TAXI SUR', TarjetaId: 3 } as never);
    vi.useFakeTimers({ now: new Date(2026, 11, 31, 0, 30), toFake: ['Date'] });
    onTestFinished(() => void vi.useRealTimers());
    expect(await a(0, 30)).toContain('¿Es el mismo?');
    expect(await a(13, 0)).toContain('Gasto anotado'); // ya es otro dia
    expect(filas).toHaveLength(3);
  });
  it('cada tarjeta lleva su icono', () => {
    const de = (Banco: string, Alias: string, Tipo: 'C' | 'D' | 'B' = 'C') => iconoDe({ Banco, Alias, Tipo });
    expect([de('BCP', 'BCP LATAM PASS GOLD'), de('BCP', 'QORE'), de('BCP', 'iO'), de('BCP', 'CLASICA', 'D'), de('Yape', 'Personal', 'B'), de('Interbank', 'Compras'), de('Otro banco', 'Mia')]).toEqual(['💳🟡', '💳🔵', '💳⚫', '💳🟠', '📱🟣', '💳🟢', '💳']);
  });
  it('avisa si se pasa de su limite del mes', async () => {
    const { plan, servicio, enviados, escribir } = montar();
    plan.Gasto = 50;
    vi.useFakeTimers({ now: ahora });
    expect(await escribir(100, 'gasté 20 en almuerzo con yape')).not.toContain('límite');
    expect(await escribir(100, 'gasté 42 en cena con yape')).toContain('Ya pasó su límite del mes por S/ 12.00');
    vi.useRealTimers();
    const n = enviados.length;
    await servicio.revisar(ahora);
    await servicio.revisar(ahora);
    expect(enviados.slice(n).filter((e) => e.chat_id === 100).map((e) => e.text)).toEqual([expect.stringContaining('Superó su límite del mes')]);
  });
  it('se presenta, y si algo falta dice que falto y lo pregunta', async () => {
    const { filas, escribir } = montar();
    for (const t of ['/start', '¿quién eres?', '¿qué puedes hacer?']) expect(await escribir(100, t), t).toMatch(/Hola, Ana![^]*Soy su asistente/);
    const n = filas.length;
    expect(await escribir(100, 'gasté en almuerzo')).toContain('¿Cuánto fue «almuerzo»?');
    expect(await escribir(100, '15')).toMatch(/Gasto anotado\nS\/ 15\.00 · almuerzo/);
    expect(await escribir(100, 'gasté')).toContain('¿Cuánto gastó?');
    expect(await escribir(100, 'cancelar')).toContain('lo dejo');
    expect(await escribir(100, 'recibí sueldo')).toContain('¿Cuánto fue «sueldo»?');
    expect(await escribir(100, '100')).toContain('Ingreso anotado');
    expect(await escribir(100, '5 pan 31/02')).toContain('Ese día no existe');
    expect(await escribir(100, '2 panes 5')).toContain('más de un número');
    expect(await escribir(100, '0 pan')).toContain('mayor que cero');
    expect(await escribir(100, 'blablabla')).toContain('No le entendí');
    expect(filas).toHaveLength(n + 2);
  });
  it('la de credito va de cierre a cierre, suma igual que la web y deja ver por mes', async () => {
    const { filas, enviados, escribir, tocar } = montar();
    vi.useFakeTimers({ now: ahora });
    try {
      const g = (Fecha: Date, Monto: number, Descripcion: string, TarjetaId: number | null) => filas.push({ Id: 300 + filas.length, UsuarioId: 1, Fecha, Monto, Descripcion, TarjetaId, CategoriaId: 5, categoria: { Id: 5, Nombre: 'Alimentacion', Tipo: 'G' } } as never);
      g(new Date(2026, 10, 25), 1, 'fuera', 2); g(new Date(2026, 10, 26), 10, 'primer dia', 2); g(new Date(2026, 11, 25), 20, 'dia de cierre', 2);
      g(new Date(2026, 11, 26), 40, 'nuevo', 2); g(new Date(2026, 11, 28), 5, 'otra tarjeta', 1); g(new Date(2026, 11, 29), -4, 'devolucion', 2);
      const boton = (t: string) => (enviados.filter((e) => e.reply_markup).at(-1)!.reply_markup!.inline_keyboard!.flat() as { text: string; callback_data: string }[]).find((b) => b.text.includes(t));
      const web = porPagar({ Id: 2, Tipo: 'C', DiaCorte: 25, DiaPago: 20 }, conBilleteras(2, [], filas as never), ahora)!;
      expect([web.proximo.consumos, web.siguiente!.consumos]).toEqual([30, 36]);
      expect(await escribir(100, 'reporte de la dorada')).toMatch(/Dorada[^]*Del 26 dic[^]*2026 al 25 ene[^]*2027\n📅 Se paga hasta el 20 feb[^]*Gastó: S\/ 36\.00/);
      expect(boton('Siguiente ▶️')).toBeUndefined();
      expect(await tocar(100, boton('Periodo anterior')!.callback_data)).toMatch(/Del 26 nov[^]*al 25 dic[^]*20 ene[^]*Gastó: S\/ 30\.00[^]*estado de cuenta/);
      expect(await tocar(100, boton('Siguiente ▶️')!.callback_data)).toContain('S/ 36.00');
      expect(await tocar(100, boton('Ver por mes')!.callback_data)).toMatch(/Este mes|Diciembre de 2026/);
      expect(enviados.at(-1)!.text ?? enviados.at(-2)!.text).toContain('S/ 56.00');
      expect(await tocar(100, boton('De cierre a cierre')!.callback_data)).toContain('S/ 36.00');
      for (const t of ['estado de cuenta de la dorada', 'reporte de la dorada del periodo anterior', 'reporte de la dorada cierre de diciembre']) expect(await escribir(100, t), t).toContain('S/ 30.00');
      expect(await escribir(100, 'reporte de la dorada cierre de enero')).toContain('S/ 36.00');
      expect(await escribir(100, 'reporte de la tarjeta 2222')).toContain('S/ 36.00');
      expect(await escribir(100, 'reporte de la dorada de diciembre')).toContain('S/ 56.00');
      expect(await escribir(100, 'reporte de la dorada en pdf')).toMatch(/S\/ 36\.00\n📅 Se paga hasta el 20 feb/);
      expect(await escribir(100, 'reporte de clasica')).toMatch(/Diciembre de 2026[^]*S\/ 5\.00/);
      await escribir(100, 'reporte por tarjeta');
      expect(boton('Dorada')!.text).toContain('S/ 36.00');
      expect(await escribir(100, 'mis tarjetas')).toContain('Gastado en su periodo actual: S/ 36.00');
      expect(await escribir(100, 'cierre 15')).toContain('Gasto anotado'); // el de un pantalon
    } finally { vi.useRealTimers(); }
  });
  it('si se va la conexion un momento, contesta igual y anota una sola vez', async () => {
    const { api, filas, enviados, escribir } = montar();
    const llamar = api.llamar;
    let fallos = 1;
    api.llamar = async (m: string, d: object) => { if (m === 'sendMessage' && fallos-- > 0) throw new ErrorTelegram(0); return llamar(m, d); };
    await escribir(100, 'gasté 15 en almuerzo');
    expect(enviados.filter((e) => e.text?.includes('Gasto anotado'))).toHaveLength(1);
    expect(filas).toHaveLength(2);
  });
  it('un pago antes del cierre no calla el aviso del que vence despues', async () => {
    const { servicio, enviados, pagos } = montar();
    pagos.push({ Id: 1, UsuarioId: 1, TarjetaId: 2, CuentaId: null, Fecha: '2027-01-23', Monto: 10 }); // cierra el 25
    await servicio.revisar(new Date(2027, 1, 17, 9));
    expect(enviados.filter((e) => e.chat_id === 100).map((e) => e.text)).toEqual([expect.stringContaining('vence en 3 días')]);
  });
  it('saluda por su nombre, y un saludo con un gasto se anota', async () => {
    const { filas, escribir } = montar();
    for (const s of ['Hola', 'hola bot', 'Buenos días', 'buenas']) expect(await escribir(100, s), s).toContain(', Ana!');
    expect(await escribir(100, 'Hola, gasté 15 en almuerzo')).toContain('Gasto anotado');
    expect(await escribir(100, 'buenas tardes, ¿cuánto gasté hoy?')).toContain('S/ 15.00');
    expect(filas).toHaveLength(2);
  });
  it('miles de mensajes y toques al azar: siempre contesta, no se traba y no toca lo ajeno', async () => {
    const { filas, enviados, servicio, escribir, tocar } = montar();
    let n = 7;
    const azar = (max: number) => (n = (n * 48271) % 2147483647) % max;
    const uno = <T,>(l: T[]) => l[azar(l.length)];
    const frases = ['gasté 15 en almuerzo', '8 taxi con yape', 'ayer pagué 20 de luz', '+200 venta', 'recibí 50', '15', '15.50', 'almuerzo', 'yape', 'efectivo', 'con dorada', 'era 18', 'era ayer', 'era <b>', 'editar', 'eliminar', 'eliminar taxi',
      'eliminar todo', 'cancelar', 'no', 'sí', 'es el mismo', 'es otro', 'hoy', 'ayer', '28/12', '31/02', '99/99', 'reporte', 'reporte de yape en pdf', 'reporte de noviembre', 'reporte por tarjeta', '¿cuánto gasté en taxi?', '¿cuánto me queda?', '¿cuánto debo?', 'mis tarjetas', 'últimos', 'hola', 'gracias',
      'pagué mi tarjeta', 'pagué 200 de la dorada', 'pagué la tarjeta 2222 con clasica ayer', '✅ Pagué mi tarjeta', '➕ Anotar gasto', '💰 Anotar ingreso', '📊 Ver mis gastos', '✏️ Corregir', '🗑 Eliminar', '15 pan y 8 taxi', '15 pan, 8 taxi', '1 a\n2 b\nzzz', '', '   ', '🍕', '🍕🍕 20', '-5 pan', '0 pan', '99999999999 casa', '1,2,3', '1.234.567 x', '<script>&"', 'x'.repeat(4096),
      '5 ' + 'ñ&<'.repeat(400), '\n\n\n', '/start', '/start malo', '/gastos', '/nada', 'S/', '+', '15 15 15', 'veinte', 'treinta y', 'gasté', 'el lunes', '5 pan con', 'reporte del 31/12 al 1/12', 'reporte de febrero 1999', '¿?', 'constructor', '__proto__ 5'];
    const datos = ['r:0', 'r:9', 'r:1:t3', 'r:2:xTAXI', 'q:20261201:20261231:t2', 'p:20261201:20261231:', 'p:20269999:20260101:z', 'l:20261201:20261231:', 'k:5', 'k:999', 'X:50', 'C:50:5', 'basura', '', 'g:n:0', 'g:t:2', 'g:t:77', 'g:c:1', 'g:c:0', 'g:X:900', 'g:X:5', 'i:1:0', 'i:1:50', 'T:1:999', 'M:60', 'v:999999999'];
    for (let i = 0; i < 3000; i++) {
      const antes = enviados.length;
      const teclas = enviados.slice(-15).flatMap((e) => e.reply_markup?.inline_keyboard?.flat() ?? []);
      const toca = azar(3) === 0;
      const que = toca ? (teclas.length && azar(4) ? uno(teclas).callback_data : uno(datos)) : uno(frases);
      await (toca ? tocar(100, que) : escribir(100, que));
      const nuevos = enviados.slice(antes);
      expect(nuevos.length, `sin respuesta: ${que.slice(0, 60)}`).toBeGreaterThan(0);
      for (const e of nuevos) {
        expect(e.text ?? '', que.slice(0, 60)).not.toContain('No se pudo completar');
        expect((e.text ?? '').length, que.slice(0, 60)).toBeLessThanOrEqual(4096);
        expect((e.text ?? '').replace(/&(?:amp|lt|gt);/g, ''), que.slice(0, 60)).not.toMatch(/[<>&]/);
        for (const b of e.reply_markup?.inline_keyboard?.flat() ?? []) expect(Buffer.byteLength(b.callback_data), b.callback_data).toBeLessThanOrEqual(64);
      }
      if (filas.length > 60) filas.splice(5, 40);
    }
    expect(filas.find((f) => f.Id === 50)).toMatchObject({ Monto: 999, CategoriaId: 5 });
    expect(filas.every((f) => f.UsuarioId === 1 || f.Id === 50)).toBe(true);
    expect(servicio).toBeDefined();
  }, 60_000);
  it('muestra tal cual lo que la persona escribio, sin que rompa el formato', async () => {
    const { enviados, escribir } = montar();
    await escribir(100, '5 pan <i>& queso');
    expect(enviados.at(-1)!.text).toContain('pan &lt;i&gt;&amp; queso');
  });
  it('corrige lo ultimo con "era", y cualquiera con botones', async () => {
    const { filas, escribir, tocar } = montar();
    expect(await escribir(100, 'era 18')).toBe('Aún no hay movimientos registrados.');
    await escribir(100, '15.50 almuerzo');
    const f = filas[1];
    await escribir(100, 'era 18.50');
    await escribir(100, 'era cena');
    await escribir(100, 'era con yape');
    expect(f).toMatchObject({ Monto: 18.5, Descripcion: 'cena', TarjetaId: 3, Hora: '13:20' });
    await escribir(100, 'era ayer');
    expect(f).toMatchObject({ Fecha: '2026-12-30', Hora: '' });
    expect(await escribir(100, 'editar cena')).toContain('¿Cuál quiere corregir?');
    vi.useFakeTimers({ now: ahora });
    await tocar(100, `M:${f.Id}`);
    expect(await escribir(100, 'mucho')).toContain('Escriba solo el monto');
    await escribir(100, '20');
    await tocar(100, `F:${f.Id}`);
    await escribir(100, 'hoy');
    await tocar(100, `D:${f.Id}`);
    await escribir(100, 'Este mes'); // un boton del teclado no es la descripcion
    expect(f).toMatchObject({ Monto: 20, Fecha: '2026-12-31', Descripcion: 'cena' });
    await tocar(100, `M:${f.Id}`);
    await escribir(100, 'cancelar');
    vi.useRealTimers();
    expect(await escribir(100, '99')).toContain('¿En qué fue?');
    expect(f.Monto).toBe(20);
  });
  it('elimina el que se elige, nunca todos', async () => {
    const { filas, enviados, escribir } = montar();
    await escribir(100, '15.50 almuerzo');
    await escribir(100, '8 taxi');
    const opciones = () => enviados.at(-1)!.reply_markup!.inline_keyboard!.flat().map((b) => b.callback_data);
    await escribir(100, 'eliminar');
    expect(opciones()).toEqual([`x:${filas[2].Id}`, `x:${filas[1].Id}`]);
    await escribir(100, 'Borrar gasto de 15.50');
    expect(opciones()).toEqual([`x:${filas[1].Id}`]);
    expect(await escribir(100, 'eliminar todo')).toContain('de uno en uno');
    expect(await escribir(100, 'eliminar avion')).toContain('No encontré');
    expect(await escribir(200, 'eliminar')).toMatch(/No tiene acceso/);
    expect(filas).toHaveLength(3);
  });
  it('un toque repetido no molesta, y un mensaje muy antiguo se responde con otro', async () => {
    const { servicio, filas, enviados, escribir, tocar } = montar();
    await escribir(100, '15.50 almuerzo');
    const antes = enviados.length;
    const api = (servicio as unknown as { api: { llamar: (m: string, d: object) => Promise<unknown> } }).api;
    const normal = api.llamar;
    let igual = true;
    api.llamar = async (m, d) => { if (m === 'editMessageText') throw new ErrorTelegram(400, 0, igual); return normal(m, d); };
    await tocar(100, `C:${filas[1].Id}:5`);
    expect(enviados.slice(antes).filter((e) => e.text)).toEqual([]);
    igual = false;
    expect(await tocar(100, `C:${filas[1].Id}:5`)).toContain('Gasto anotado');
  });
  it('entiende fechas sueltas y separa sin adivinar', () => {
    expect([leerFecha('28/12', ahora), leerFecha('Ayer', ahora), leerFecha('31/02', ahora), leerFecha('taxi', ahora)]).toEqual(['2026-12-28', '2026-12-30', null, null]);
    expect(separar('pan, leche 8', ahora)).toMatchObject({ partes: ['pan, leche 8'], dudoso: false });
  });
  it('el reporte muestra solo lo suyo', async () => {
    const { escribir } = montar();
    await escribir(100, '15.50 almuerzo');
    await escribir(100, '4.50 pan');
    await escribir(100, '+100 sueldo');
    const r = await escribir(100, 'Este mes');
    expect(r).toMatch(/Gastó: S\/ 20\.00\n💰 Recibió: S\/ 100\.00\n⚖️ Diferencia: S\/ 80\.00[^]*Alimentacion: S\/ 20\.00/);
    expect(r).not.toContain('999');
    expect(await escribir(100, 'reporte de alimentación')).toMatch(/Alimentacion\n\n💸 Gastó: S\/ 20\.00/);
    expect(await escribir(100, 'Últimos')).toMatch(/pan[^]*almuerzo/);
    expect(await escribir(100, 'reporte de noviembre')).toContain('No hay movimientos');
  });
  it('no atiende chats sin conectar, grupos, ni a quien le quitaron el acceso', async () => {
    const { escribir, transacciones, chats, enviados } = montar();
    expect(await escribir(999, '5 pan')).toMatch(/no está conectado/);
    expect(await escribir(200, '5 pan')).toMatch(/No tiene acceso/);
    chats.push({ UsuarioId: 3, ChatId: 300 });
    expect(await escribir(300, 'hoy')).toMatch(/no está conectado/);
    const antes = enviados.length;
    await escribir(100, '5 pan', 'group');
    expect(enviados).toHaveLength(antes);
    expect(transacciones.crear).not.toHaveBeenCalled();
  });
  it('encendido en el equipo de desarrollo solo atiende al administrador y no anota nada de los demas', async () => {
    const { servicio, escribir, tocar, chats, transacciones, personas } = montar();
    Object.assign(servicio, { local: true, bot: 'pruebabot' });
    Object.assign(personas[1], { Rol: 'A' });
    chats.push({ UsuarioId: 4, ChatId: 400 });
    personas[4] = { Id: 4, Nombre: 'Rosa Demo', Estado: 'A', Rol: 'U' };
    const codigo = (await servicio.enlace(4)).Enlace.split('start=')[1];
    for (const texto of ['5 pan', 'hola', 'ultimos', '/desconectar', '/start', `/start ${codigo}`, '/start otro']) expect(await escribir(400, texto)).toMatch(/mantenimiento/);
    expect(await tocar(400, 'x:60')).toMatch(/mantenimiento/);
    expect(await escribir(999, '5 pan')).toMatch(/mantenimiento/);
    expect(transacciones.crear).not.toHaveBeenCalled();
    expect(chats).toHaveLength(3);
    await escribir(100, '5 pan');
    expect(transacciones.crear).toHaveBeenCalledTimes(1);
    Object.assign(servicio, { local: false });
    await escribir(400, '5 pan');
    expect(transacciones.crear).toHaveBeenCalledTimes(2); // en produccion, todos
  });
  it('el enlace conecta una sola vez y vence', async () => {
    const { servicio, chats, escribir } = montar();
    Object.assign(servicio, { bot: 'pruebabot' });
    const codigo = async () => (await servicio.enlace(1)).Enlace.split('start=')[1];
    const primero = await codigo();
    const segundo = await codigo(); // pedir otro anula el anterior
    expect(await escribir(500, `/start ${primero}`)).toMatch(/venció/);
    expect(await escribir(500, `/start ${segundo}`)).toMatch(/Hola, Ana[^]*queda conectado/);
    expect(chats).toEqual([{ UsuarioId: 2, ChatId: 200 }, { UsuarioId: 1, ChatId: 500 }]); // reemplaza su chat anterior
    expect(await escribir(600, `/start ${segundo}`)).toMatch(/venció/);
    const tercero = await codigo();
    vi.useFakeTimers({ now: Date.now() + 11 * 60_000 });
    expect(await escribir(600, `/start ${tercero}`)).toMatch(/venció/);
    vi.useRealTimers();
    await escribir(500, '/desconectar');
    expect(chats).toEqual([{ UsuarioId: 2, ChatId: 200 }]);
  });
});
