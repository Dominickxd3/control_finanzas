/* Avisos por correo con un servidor SMTP falso en este equipo: no sale ningun correo real. */
import 'reflect-metadata';
import { createServer, type Server } from 'node:net';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ConfigService } from '@nestjs/config';
import { AvisosService } from '../src/avisos/avisos.service';
import { CorreoService } from '../src/avisos/correo.service';
import { correoDeAvisos } from '../src/avisos/plantilla';
import type { Usuario } from '../src/usuarios/entities/usuario.entity';

const env: Record<string, string> = {};
const config = { get: (k: string) => env[k] } as unknown as ConfigService;
const ana = { Id: 1, Nombre: 'Ana', Email: 'ana@ejemplo.test' } as Usuario;
const ahora = new Date(2026, 11, 28, 9);

function montar() {
  let filas: { UsuarioId: number; AvisoId: string }[] = [];
  const enviados = {
    find: vi.fn(async ({ where }: { where: { UsuarioId: number } }) => filas.filter((f) => f.UsuarioId === where.UsuarioId)),
    insert: vi.fn(async (n: typeof filas) => void filas.push(...n)),
    delete: vi.fn(async ({ UsuarioId, AvisoId }: { UsuarioId: number; AvisoId: { value: string[] } }) => {
      filas = filas.filter((f) => f.UsuarioId !== UsuarioId || !AvisoId.value.includes(f.AvisoId));
    }),
  };
  const transacciones = { find: vi.fn(async () => [{ Monto: 900, Fecha: new Date(2026, 11, 10), categoria: { Tipo: 'G' } }]) };
  const tarjetas = { listar: vi.fn(async (): Promise<object[]> => { throw new Error("Invalid column name 'Marca'"); }) };
  const metas = { listar: vi.fn(async () => []) };
  const activos = new Map([[1, true]]);
  const usuarios = {
    conCorreo: vi.fn(async () => [ana]),
    correoActivo: vi.fn(async (id: number) => activos.get(id) ?? false),
    fijarCorreo: vi.fn(async (id: number, a: boolean) => void activos.set(id, a)),
    planMensual: vi.fn(async () => ({ Ingreso: 3000, Gasto: 1000 })),
  };
  const estados = { listar: async () => ({ Disponible: true, Tarjetas: {} }) };
  const buzon = { estado: vi.fn(async (): Promise<{ Movimientos: object[]; Pagos: object[] }> => ({ Movimientos: [], Pagos: [] })) };
  const correo = { disponible: true, enviar: vi.fn(async (_c: { para: string; asunto: string; texto: string }) => {}) };
  const servicio = new AvisosService(...([enviados, transacciones, tarjetas, metas, usuarios, correo, config, estados, buzon] as unknown as ConstructorParameters<typeof AvisosService>));
  return { servicio, correo, usuarios, activos, tarjetas, transacciones, buzon, filas: () => filas };
}

describe('envio de avisos', () => {
  it('manda los nuevos en un solo correo y no los repite', async () => {
    const { servicio, correo } = montar();
    await servicio.revisar(ahora);
    await servicio.revisar(ahora);
    expect(correo.enviar).toHaveBeenCalledTimes(1);
    expect(correo.enviar.mock.lastCall![0]).toMatchObject({ para: 'ana@ejemplo.test', asunto: 'Tiene 2 avisos nuevos' });
    expect(correo.enviar.mock.lastCall![0].texto).toContain('Ya usó el 90 % de su límite');
  });

  it('lo ya pagado no avisa, lo haya anotado o lo dijera el correo del banco', async () => {
    const enviado = async (Movimientos: object[], Pagos: object[], falla = false) => {
      const m = montar();
      m.tarjetas.listar.mockResolvedValue([{ Id: 2, UsuarioId: 1, Banco: 'BCP', Alias: 'Dorada', Tipo: 'C', Ultimos4: '2222', NumerosAnteriores: ['3333'], DiaCorte: 15, DiaPago: 30 }]);
      m.transacciones.find.mockResolvedValue([{ Monto: 900, Fecha: new Date(2026, 11, 10), TarjetaId: 2, categoria: { Tipo: 'G' } }] as never);
      if (falla) m.buzon.estado.mockRejectedValue(new Error('sin base')); else m.buzon.estado.mockResolvedValue({ Movimientos, Pagos });
      await m.servicio.revisar(ahora);
      return m.correo.enviar.mock.lastCall![0].texto;
    };
    const delBanco = (Monto: number) => ({ Tipo: 'T', Fecha: '2026-12-20', Monto, Cuenta: '5011', Tarjeta: '2222', Detalle: 'VISA ORO' });
    const anotado = (Monto: number) => ({ Id: 1, TarjetaId: 2, CuentaId: null, Fecha: '2026-12-21', Monto });
    expect(await enviado([], [])).toMatch(/Su tarjeta vence en 2 días[^]*900\.00/);
    expect(await enviado([delBanco(900)], [])).not.toContain('Su tarjeta vence');
    expect(await enviado([{ ...delBanco(900), Tarjeta: '3333' }], [])).not.toContain('Su tarjeta vence'); // con el numero de antes de renovarla
    expect(await enviado([], [anotado(900)])).not.toContain('Su tarjeta vence');
    expect(await enviado([delBanco(450)], [anotado(450)])).toMatch(/Su tarjeta vence[^]*450\.00/); // es el mismo pago: no cuenta dos veces
    expect(await enviado([], [], true)).not.toContain('Su tarjeta vence'); // si no se sabe, no se le pide pagar
  });

  it('si el envio falla, lo reintenta en la siguiente revision', async () => {
    const { servicio, correo, filas } = montar();
    correo.enviar.mockRejectedValueOnce(new Error('sin red'));
    await servicio.revisar(ahora);
    expect(filas()).toEqual([]);
    await servicio.revisar(ahora);
    expect(correo.enviar).toHaveBeenCalledTimes(2);
    expect(filas()).toHaveLength(2);
  });

  it('un usuario con fallo no deja sin correo a los demas', async () => {
    const { servicio, correo, usuarios } = montar();
    usuarios.conCorreo.mockResolvedValue([ana, { ...ana, Id: 2, Email: 'beto@ejemplo.test' }]);
    correo.enviar.mockRejectedValueOnce(new Error('buzon lleno'));
    await servicio.revisar(ahora);
    expect(correo.enviar.mock.lastCall![0].para).toBe('beto@ejemplo.test');
  });

  it('no escribe de noche ni sin SMTP', async () => {
    const { servicio, correo, usuarios } = montar();
    for (const h of [0, 7, 22]) await servicio.revisar(new Date(2026, 11, 28, h));
    correo.disponible = false;
    await servicio.revisar(ahora);
    expect(usuarios.conCorreo).not.toHaveBeenCalled();
  });

  it('solo queda activado si el correo de prueba sale', async () => {
    const { servicio, correo, activos } = montar();
    activos.set(1, false);
    correo.enviar.mockRejectedValueOnce(new Error('clave incorrecta'));
    await expect(servicio.activar(ana, true)).rejects.toThrow('correo de prueba');
    expect(activos.get(1)).toBe(false);
    expect(await servicio.activar(ana, true)).toEqual({ Activo: true, Disponible: true, Correo: 'ana@ejemplo.test' });
    await servicio.activar(ana, true); // ya activo: no manda otro
    expect(correo.enviar).toHaveBeenCalledTimes(2);
    expect((await servicio.activar(ana, false)).Activo).toBe(false);
  });
});

it('el correo escapa los textos del usuario', () => {
  const { html } = correoDeAvisos('<b>Ana</b>', [{ id: 'x', tipo: 'meta', tono: 'mal', titulo: 'T', detalle: '<img src=x onerror=1>', a: '/' }]);
  expect(html).not.toMatch(/<img|<b>Ana/);
  expect(html).toContain('&lt;img');
});

describe('SMTP', () => {
  let servidor: Server;
  let recibido = '';
  beforeAll(async () => {
    servidor = createServer((s) => {
      let datos = false;
      s.write('220 prueba\r\n');
      s.on('error', () => {});
      s.on('data', (b) => {
        const t = b.toString();
        recibido += t;
        if (datos) { if (recibido.endsWith('\r\n.\r\n')) { datos = false; s.write('250 ok\r\n'); } }
        else if (t.startsWith('DATA')) { datos = true; s.write('354 siga\r\n'); }
        else if (t.startsWith('QUIT')) s.end('221 adios\r\n');
        else s.write('250 ok\r\n');
      });
    });
    await new Promise<void>((r) => servidor.listen(0, '127.0.0.1', r));
  });
  afterAll(() => servidor.close());
  beforeEach(() => Object.keys(env).forEach((k) => delete env[k]));

  it('entrega el mensaje con remitente y destinatario correctos', async () => {
    Object.assign(env, { SMTP_HOST: '127.0.0.1', SMTP_PORT: String((servidor.address() as { port: number }).port), SMTP_FROM: 'app@ejemplo.test' });
    const correo = new CorreoService(config);
    expect(correo.disponible).toBe(true);
    await correo.enviar({ para: 'ana@ejemplo.test', asunto: 'Prueba', texto: 'Hola', html: '<p>Hola</p>' });
    expect(recibido).toContain('MAIL FROM:<app@ejemplo.test>');
    expect(recibido).toContain('RCPT TO:<ana@ejemplo.test>');
    expect(recibido).toMatch(/Subject: Prueba/);
  });

  it('sin SMTP_* no esta disponible', () => expect(new CorreoService(config).disponible).toBe(false));
});
