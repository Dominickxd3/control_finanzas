import 'reflect-metadata';
import { createHmac } from 'node:crypto';
import { ConfigService } from '@nestjs/config';
import { describe, expect, it, vi, afterEach } from 'vitest';
import { firmaValida, mensajes } from '../src/whatsapp/webhook';
import { WhatsappApi, ventanaAbierta } from '../src/whatsapp/whatsapp.api';
import { WhatsappService } from '../src/whatsapp/whatsapp.service';

const config = (confirmado = true) => new ConfigService({
  WHATSAPP_ENABLED: 'true', WHATSAPP_FREE_SERVICE_CONFIRMED: String(confirmado),
  WHATSAPP_BOT_NUMBER: '15550000000', WHATSAPP_PHONE_NUMBER_ID: '123', WHATSAPP_BUSINESS_ACCOUNT_ID: '456',
  WHATSAPP_API_VERSION: 'v25.0', WHATSAPP_ACCESS_TOKEN: 'fake-token',
  WHATSAPP_APP_SECRET: 'fake-secret', WHATSAPP_VERIFY_TOKEN: 'fake-verify',
});
const evento = (phone = '123', business = '456') => ({
  object: 'whatsapp_business_account', entry: [{ id: business, changes: [{ field: 'messages', value: {
    metadata: { phone_number_id: phone }, statuses: [{ id: 'wamid.status' }],
    messages: [{ id: 'wamid.abc', from: '51900000001', timestamp: String(Math.floor(Date.now()/1000)), type: 'text', text: { body: 'hola' } }],
  } }] }],
});
afterEach(() => vi.unstubAllGlobals());

describe('WhatsApp webhook', () => {
  it('comprueba HMAC sobre bytes exactos, no JSON reconstruido', () => {
    const raw = Buffer.from('{ "a": 1 }');
    const firma = 'sha256=' + createHmac('sha256', 'secret').update(raw).digest('hex');
    expect(firmaValida(raw, firma, 'secret')).toBe(true);
    expect(firmaValida(Buffer.from('{"a":1}'), firma, 'secret')).toBe(false);
    expect(firmaValida(raw, firma, 'incorrecto')).toBe(false);
    expect(firmaValida(raw, 'sha256=0', 'secret')).toBe(false);
    expect(firmaValida(undefined, firma, 'secret')).toBe(false);
  });
  it('filtra otros teléfonos, cuentas y estados', () => {
    expect(mensajes(evento(), '123', '456')).toMatchObject([{ waId: '51900000001', id: 'wamid.abc', texto: 'hola' }]);
    expect(mensajes(evento('999'), '123', '456')).toEqual([]);
    expect(mensajes(evento('123', '999'), '123', '456')).toEqual([]);
    expect(mensajes({ object: 'whatsapp_business_account', entry: [{}] }, '123', '456')).toEqual([]);
  });
});

describe('transporte WhatsApp', () => {
  it('bloquea por defecto, sin contexto y fuera de 24 horas', async () => {
    const fetch = vi.fn(); vi.stubGlobal('fetch', fetch);
    const desactivado = new WhatsappApi(config(false));
    desactivado.abrir(1, '51900000001', Date.now());
    await expect(desactivado.texto(1, 'hola')).rejects.toThrow('bloqueado');
    const api = new WhatsappApi(config());
    await expect(api.texto(2, 'hola')).rejects.toThrow('bloqueado');
    api.abrir(2, '51900000002', Date.now() - 24*3600*1000);
    await expect(api.texto(2, 'hola')).rejects.toThrow('bloqueado');
    expect(ventanaAbierta(Date.now() + 1000)).toBe(false);
    expect(fetch).not.toHaveBeenCalled();
  });
  it('dirige respuestas a su remitente y no acepta plantillas ni callbacks ajenos', async () => {
    const fetch = vi.fn(async (_url: string, _opts: RequestInit) => ({ ok: true, json: async () => ({}) }));
    vi.stubGlobal('fetch', fetch);
    const api = new WhatsappApi(config());
    api.abrir(1, '51900000001', Date.now());
    api.abrir(2, '51900000002', Date.now());
    await Promise.all([api.llamar('sendMessage', { chat_id: 1, text: '<b>A</b>', reply_markup: { inline_keyboard: [[{ text: 'Eliminar', callback_data: 'x:5' }]] } }), api.texto(2, 'B')]);
    const payloads = fetch.mock.calls.map(([,opts]) => JSON.parse(String(opts.body)));
    expect(payloads.map(p => p.to)).toEqual(['51900000001', '51900000002']);
    expect(payloads.every(p => p.type === 'text')).toBe(true);
    const codigo = payloads[0].text.body.match(/OP-[A-F0-9]+-1/)![0];
    expect(api.tomarOpcion(2, codigo)).toBeUndefined();
    expect(api.tomarOpcion(1, codigo)).toBe('x:5');
    expect(api.tomarOpcion(1, codigo)).toBeUndefined();
    await expect(api.llamar('template', {})).rejects.toThrow();
    api.cerrar(1);
    await expect(api.texto(1, 'hola')).rejects.toThrow();
  });
});

describe('servicio WhatsApp multiusuario', () => {
  it('procesa cada ID una vez y usa exclusivamente la cuenta vinculada al remitente', async () => {
    const ids = new Set<string>();
    const motor = { atenderExterno: vi.fn(async () => {}), limpiarSesionExterna: vi.fn() };
    const query = vi.fn(async (sql: string, args: string[]) => {
      if (sql.startsWith('INSERT INTO dbo.WhatsappMensajes')) {
        if (ids.has(args[0])) return [];
        ids.add(args[0]); return [{ MensajeId: args[0] }];
      }
      if (sql.includes('WHERE WaId')) return args[0] === '51900000001' ? [{ Id: 101, UsuarioId: 1 }] :
        args[0] === '51900000002' ? [{ Id: 202, UsuarioId: 2 }] : [];
      throw new Error('consulta inesperada');
    });
    const servicio = new WhatsappService(config(), { query } as never, { crearMotorExterno: () => motor } as never,
      { findById: async (Id: number) => ({ Id, Estado: Id === 2 ? 'B' : 'A' }) } as never, { emitir: vi.fn() } as never);
    vi.spyOn(servicio.api, 'texto').mockResolvedValue();
    const a = { id: 'wamid.1', waId: '51900000001', fecha: Date.now(), texto: 'gasté 15 en almuerzo' };
    await Promise.all([servicio.recibir(a), servicio.recibir(a), servicio.recibir({ ...a, id: 'wamid.2', waId: '51900000002' }),
      servicio.recibir({ ...a, id: 'wamid.3', waId: '51900000003' })]);
    expect(motor.atenderExterno).toHaveBeenCalledTimes(1);
    expect(motor.atenderExterno).toHaveBeenCalledWith({ Id: 1, Estado: 'A' }, 101, a.texto, new Date(a.fecha), undefined);
    expect(servicio.api.texto).toHaveBeenCalledTimes(2);
  });
});

describe('vinculación WhatsApp', () => {
  it('guarda un hash, exige el número indicado y no reutiliza el código', async () => {
    type Pendiente = { usuario: number; waId: string; hash: string };
    let pendiente: Pendiente | undefined;
    const vinculos: { Id: number; UsuarioId: number; WaId: string }[] = [];
    const query = vi.fn(async (sql: string, args: any[] = []) => {
      if (sql.startsWith('SELECT Id FROM dbo.WhatsappVinculaciones')) return vinculos.filter(v => v.UsuarioId === args[0] || v.WaId === args[1]);
      if (sql.startsWith('SELECT Id, UsuarioId, WaId')) return vinculos.filter(v => v.WaId === args[0]);
      if (sql.startsWith('DELETE FROM dbo.WhatsappCodigos OUTPUT')) {
        if (pendiente?.hash !== args[0] || pendiente?.waId !== args[1]) return [[], 0];
        const id = pendiente!.usuario; pendiente = undefined; return [[{ UsuarioId: id }], 1];
      }
      if (sql.startsWith('DELETE FROM dbo.WhatsappCodigos')) { pendiente = undefined; return [[], 1]; }
      if (sql.startsWith('INSERT INTO dbo.WhatsappCodigos')) { pendiente = { usuario: args[0], waId: args[1], hash: args[2] }; return []; }
      if (sql.startsWith('SELECT Id FROM dbo.Usuarios')) return [{ Id: args[0] }];
      if (sql.startsWith('INSERT INTO dbo.WhatsappVinculaciones')) { vinculos.push({ Id: 7, UsuarioId: args[0], WaId: args[1] }); return []; }
      if (sql.startsWith('INSERT INTO dbo.WhatsappMensajes')) return [{ MensajeId: args[0] }];
      throw new Error('consulta inesperada');
    });
    const db = { query, transaction: async (_isolation: string, fn: (manager: unknown) => Promise<unknown>) => fn({ query }) };
    const service = new WhatsappService(config(), db as never, { crearMotorExterno: () => ({}) } as never, {} as never, { emitir: vi.fn() } as never);
    const texto = vi.spyOn(service.api, 'texto').mockResolvedValue();
    const { Enlace } = await service.enlace(1, '+51900000001');
    const mensaje = new URL(Enlace).searchParams.get('text')!;
    expect(mensaje).toMatch(/^VINCULAR [\w-]{32}$/);
    expect(pendiente?.hash).toMatch(/^[a-f0-9]{64}$/);
    expect(pendiente?.hash).not.toContain(mensaje.split(' ')[1]);
    const evento = { id: 'wamid.wrong', waId: '51900000002', fecha: Date.now(), texto: mensaje };
    await service.recibir(evento);
    expect(vinculos).toHaveLength(0);
    expect(pendiente).toBeDefined();
    await service.recibir({ ...evento, id: 'wamid.right', waId: '51900000001' });
    expect(vinculos).toMatchObject([{ UsuarioId: 1, WaId: '51900000001' }]);
    expect(pendiente).toBeUndefined();
    await service.recibir({ ...evento, id: 'wamid.retry', waId: '51900000002' });
    expect(vinculos).toHaveLength(1);
    expect(texto).toHaveBeenCalledTimes(3);
  });
});
