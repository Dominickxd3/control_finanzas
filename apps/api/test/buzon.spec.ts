/* Avisos del banco: correos inventados, sin conectarse a ningun buzon. */
import 'reflect-metadata';
import { EventEmitter } from 'node:events';
import { describe, expect, it, vi } from 'vitest';
import { FindOperator } from 'typeorm';
import { simpleParser } from 'mailparser';
import { NO_DISPONIBLE } from '../src/common/columna';
import { BuzonService } from '../src/buzon/buzon.service';
import { LectorService } from '../src/buzon/lector.service';
import { aMensaje, direccionDe, duenoDe, firmadoPor } from '../src/buzon/mensaje';

const BUZON = 'app@ejemplo.test';
const SECRETO = 'secreto-de-prueba';
const OK = 'mx.ejemplo.test; dkim=pass header.i=@notificacionesbcp.com.pe header.s=s1; spf=fail';
const correo = ({ para = direccionDe(1, BUZON, SECRETO), auth = OK, asunto = 'Realizaste un retiro de tu wardadito.', id = '<a@x>', cuerpo = '<table><tr><td>Total retirado</td><td>S/ 25.00</td></tr><tr><td>Operaci&oacute;n realizada</td><td>Retiro</td></tr><tr><td>Fecha y hora</td><td>29 de diciembre de 2026 - 20:03:26</td></tr><tr><td>Origen</td><td>Wardadito Tarjeta</td></tr><tr><td>Destino</td><td>AHOR. *************011</td></tr></table>', extra = '' } = {}) =>
  [`Delivered-To: ${para}`, `Authentication-Results: ${auth}`, ...(extra ? [extra] : []), 'From: BCP <notificaciones@notificacionesbcp.com.pe>', 'To: ana@ejemplo.test', `Subject: ${asunto}`, `Message-ID: ${id}`, `Date: ${new Date().toUTCString()}`, 'Content-Type: text/html; charset=utf-8', '', cuerpo].join('\r\n');

const compra = (id: string, usuario = 1, numero = '1111') => correo({ id, para: direccionDe(usuario, BUZON, SECRETO), asunto: 'Realizaste un consumo con tu Tarjeta de Crédito BCP',
  cuerpo: `<table><tr><td>Total del consumo</td><td>S/ 8.00</td></tr><tr><td>Operación realizada</td><td>Consumo Tarjeta de Crédito</td></tr><tr><td>Fecha y hora</td><td>26 de diciembre de 2026 - 08:26 AM</td></tr><tr><td>Número de Tarjeta de Crédito</td><td>************${numero}</td></tr><tr><td>Empresa</td><td>BODEGA DEMO</td></tr><tr><td>Número de operación</td><td>0001</td></tr></table>` });

/** Como lo arma Gmail al "Reenviar como archivo adjunto" */
const reenvio = (adjuntos: string[], { de = 'ana@ejemplo.test', auth = 'mx; dkim=pass header.i=@ejemplo.test', extra = '', para = direccionDe(1, BUZON, SECRETO) } = {}) =>
  [`Delivered-To: ${para}`, `Authentication-Results: ${auth}`, `From: Ana <${de}>`, ...(extra ? [extra] : []), `To: ${para}`, 'Subject: Fwd', 'Message-ID: <r@x>', `Date: ${new Date().toUTCString()}`, 'MIME-Version: 1.0', 'Content-Type: multipart/mixed; boundary="sep"', '',
    '--sep', 'Content-Type: text/plain; charset="UTF-8"', '', '',
    ...adjuntos.flatMap((a, i) => ['--sep', `Content-Type: message/rfc822; name="${i}.eml"`, `Content-Disposition: attachment; filename="${i}.eml"`, 'Content-Transfer-Encoding: base64', '', Buffer.from(a).toString('base64').replace(/.{76}/g, '$&\r\n')]), '--sep--', ''].join('\r\n');

type Fila = Record<string, unknown>;
function montar(crudos: string[], gastos: Fila[] = []) {
  const filas: Fila[] = [];
  // Un operador (IsNull) se cumple si no hay dato
  const cumple = (f: Fila, w: Fila) => Object.entries(w).every(([k, v]) => (v instanceof Date ? (f[k] as Date).getTime() === v.getTime() : v && typeof v === 'object' ? f[k] == null : f[k] === v));
  const cambiar = async (lista: Fila[], w: Fila, d: Fila) => {
    const suyas = lista.filter((f) => cumple(f, w));
    suyas.forEach((f) => Object.assign(f, d));
    return { affected: suyas.length };
  };
  const manager = {
    find: async (_e: unknown, { where, select }: { where: Fila; select?: Fila }) => gastos.filter((g) => g.UsuarioId === where.UsuarioId).map((g) => (select?.TarjetaId ? g : { ...g, TarjetaId: undefined })), // como la base: la tarjeta solo si se pide
    create: (_e: unknown, d: Fila) => d,
    save: async (_e: unknown, d: Fila) => { const g = { Id: 100 + gastos.length, categoria: { Tipo: 'G', Nombre: 'Otros gastos' }, ...d }; gastos.push(g); return g; },
    update: async (e: { name: string }, w: Fila, d: Fila) => cambiar(e.name === 'Transaccion' ? gastos : filas, w, d),
    transaction: async (f: (m: unknown) => Promise<unknown>) => f(manager),
  };
  const tarjetas = { listar: vi.fn(async (id: number): Promise<Fila[]> => [{ Id: id * 10, Tipo: 'C', Ultimos4: '1111', NumerosAnteriores: [] }]) };
  const categorias = { listar: async () => [{ Id: 7, Nombre: 'Otros gastos', Tipo: 'G' }] };
  const repo = {
    manager,
    find: vi.fn(async ({ where: w }: { where: Fila }) => filas.filter((f) => (w.Hora ? f.TransaccionId && f.Hora : w.Tipo ? f.Tipo === 'C' && !f.TransaccionId : f.UsuarioId === w.UsuarioId && (!w.TransaccionId || f.TransaccionId)))),
    update: async (w: Fila, d: Fila) => cambiar(filas, w, d),
    existsBy: vi.fn(async (w: Record<string, unknown>) => filas.some((f) => f.UsuarioId === w.UsuarioId && f.MensajeId === w.MensajeId)),
    delete: async ({ Id, UsuarioId, MensajeId }: Fila) => {
      const i = filas.findIndex((f) => f.Id === Id && f.UsuarioId === UsuarioId && String(f.MensajeId).startsWith((MensajeId as FindOperator<string>).value.replace('%', '')));
      if (i >= 0) filas.splice(i, 1);
      return { affected: i >= 0 ? 1 : 0 };
    },
    insert: vi.fn(async (f: Record<string, unknown>) => void filas.push({ Id: filas.length + 1, ...f })),
  };
  const lector = { buzon: BUZON, recorrer: vi.fn(async (_v: Set<string>, usar: (m: ReturnType<typeof aMensaje>) => Promise<void>) => { for (const c of crudos) await usar(aMensaje(await simpleParser(c))); }) };
  const events = { emitir: vi.fn() };
  const config = { getOrThrow: () => SECRETO };
  const usuarios = { findById: async (id: number) => ({ Id: id, Email: id === 1 ? 'Ana@ejemplo.test' : 'luis@ejemplo.test' }), findByEmail: async (e: string) => (e === 'ana@ejemplo.test' ? { Id: 1, Email: 'Ana@ejemplo.test', Estado: 'A' } : e === 'espera@ejemplo.test' ? { Id: 3, Email: e, Estado: 'P' } : null) };
  return { filas, gastos, tarjetas, repo, lector, events, servicio: new BuzonService(...([repo, lector, tarjetas, categorias, events, config, usuarios] as unknown as ConstructorParameters<typeof BuzonService>)) };
}

describe('avisos del banco por correo', () => {
  it('anota cada aviso una vez y solo en la cuenta de su dueño', async () => {
    const { servicio, filas, events } = montar([correo(), correo({ para: direccionDe(2, BUZON, SECRETO), id: '<b@x>' })]);
    await servicio.leer();
    await servicio.leer();
    expect(filas).toHaveLength(2);
    expect((await servicio.estado(1)).Movimientos).toMatchObject([{ UsuarioId: 1, Tipo: 'S', Fecha: '2026-12-29', Monto: 25, Cuenta: '011', Tarjeta: null, Detalle: 'TARJETA' }]);
    expect((await servicio.estado(2)).Movimientos).toHaveLength(1);
    expect((await servicio.estado(3)).Movimientos).toHaveLength(0);
    expect(events.emitir.mock.calls).toEqual([[1, 'buzon'], [2, 'buzon']]);
  });

  it('guarda el pago que anota la persona y solo deja quitar los suyos', async () => {
    const { servicio, filas, tarjetas } = montar([correo()]);
    tarjetas.listar.mockImplementation(async (id) => (id === 1 ? [{ Id: 10, Tipo: 'C' }, { Id: 11, Tipo: 'D' }] : []));
    const pago = { TarjetaId: 10, CuentaId: 11, Fecha: '2026-12-28', Monto: 200 };
    await servicio.leer();
    expect(await servicio.anotarPago(1, pago)).toEqual({ mensaje: 'Pago anotado' }); // la web espera un cuerpo
    expect(await servicio.anotarPago(1, { ...pago, CuentaId: null, Fecha: '2026-12-30' })).toMatchObject({ Repetido: { Fecha: '2026-12-28', DelBanco: false } });
    expect(filas).toHaveLength(2);
    await servicio.anotarPago(1, { ...pago, CuentaId: null, Otro: true });
    expect(String(filas[1].MensajeId)).toHaveLength(64);
    const e = await servicio.estado(1);
    expect([e.Movimientos.length, e.Pagos]).toEqual([1, [{ Id: 2, ...pago }, { Id: 3, ...pago, CuentaId: null, Otro: true }]]);
    expect(JSON.stringify(e)).not.toContain('MensajeId');
    for (const malo of [{ ...pago, TarjetaId: 11 }, { ...pago, CuentaId: 10 }]) await expect(servicio.anotarPago(1, malo)).rejects.toThrow(/no encontrada/);
    await expect(servicio.anotarPago(2, pago)).rejects.toThrow('Tarjeta no encontrada');
    await expect(servicio.quitarPago(2, 2)).rejects.toThrow('Pago no encontrado');
    await expect(servicio.quitarPago(1, 1)).rejects.toThrow('Pago no encontrado'); // lo dijo el banco
    expect(await servicio.quitarPago(1, 2)).toEqual({ mensaje: 'Pago quitado' });
    expect((await servicio.estado(1)).Pagos.map((p) => p.Id)).toEqual([3]);
  });

  it('descarta lo que no es del banco o no se sabe de quien es', async () => {
    const mia = direccionDe(1, BUZON, SECRETO);
    const { servicio, filas } = montar([
      correo({ auth: 'mx.ejemplo.test; dkim=fail header.i=@notificacionesbcp.com.pe', extra: `Authentication-Results: ${OK}` }), // la segunda la puso el remitente
      correo({ auth: 'mx; dkim=pass header.i=@notificacionesbcp.com.pe.malo.test' }), correo({ auth: 'mx; dkim=pass header.i=@falsonotificacionesbcp.com.pe' }),
      correo({ para: BUZON }), correo({ para: mia.replace('cf1-', 'cf2-') }), correo({ para: `${mia}, ${direccionDe(2, BUZON, SECRETO)}` }),
    ]);
    await servicio.leer();
    expect(filas).toEqual([]);
    expect([duenoDe(mia, BUZON, SECRETO), duenoDe(mia, BUZON, 'otro')]).toEqual([1, null]);
    expect([firmadoPor(OK, 'notificacionesbcp.com.pe'), firmadoPor('mx; dmarc=pass (p=reject) header.from=notificacionesbcp.com.pe', 'notificacionesbcp.com.pe')]).toEqual([true, true]);
  });

  it('una compra crea su gasto en la tarjeta de su dueño, sin repetir lo ya anotado', async () => {
    const { servicio, gastos, filas } = montar([compra('<1@x>'), compra('<2@x>'), compra('<3@x>', 2)],
      [{ Id: 50, UsuarioId: 1, Monto: 8, Fecha: new Date(2026, 11, 25), Descripcion: 'pan', categoria: { Tipo: 'G', Nombre: 'Otros gastos' } }]);
    await servicio.leer();
    await servicio.leer();
    // La primera es la que anoto a mano; la segunda es otra compra igual; la tercera es de otra persona
    expect(filas.map((f) => f.TransaccionId)).toEqual([50, 101, 102]);
    expect(gastos.slice(1)).toMatchObject([
      { UsuarioId: 1, TarjetaId: 10, Monto: 8, CategoriaId: 7, Descripcion: 'BODEGA DEMO', Fecha: new Date(2026, 11, 26) },
      { UsuarioId: 2, TarjetaId: 20, Monto: 8 },
    ]);
    gastos.splice(1); // si borra el gasto, el correo no lo vuelve a crear
    await servicio.leer();
    expect(gastos).toHaveLength(1);
  });

  it('una compra con la tarjeta no se toma por un Yapeo del mismo monto', async () => {
    const { servicio, filas, tarjetas } = montar([compra('<1@x>')], [{ Id: 50, UsuarioId: 1, TarjetaId: 5, Monto: 8, Fecha: new Date(2026, 11, 25), Descripcion: 'ROSA PRU', categoria: { Tipo: 'G', Nombre: 'Otros gastos' } }]);
    tarjetas.listar.mockResolvedValue([{ Id: 10, Tipo: 'C', Ultimos4: '1111', NumerosAnteriores: [] }, { Id: 4, Tipo: 'D' }, { Id: 5, Tipo: 'B', Banco: 'Yape', VinculadaId: 4 }]);
    await servicio.leer();
    expect(filas.map((f) => f.TransaccionId)).toEqual([101]);
  });

  it('guarda la hora del aviso y la pasa a su gasto; sin su columna espera', async () => {
    const { servicio, gastos, filas, repo } = montar([compra('<1@x>'), compra('<2@x>')], [{ Id: 50, UsuarioId: 1, Monto: 8, Fecha: new Date(2026, 11, 25), Descripcion: 'pan', categoria: { Tipo: 'G', Nombre: 'Otros gastos' } }]);
    const normal = repo.update;
    repo.update = async (w, d) => { if ('Hora' in d) throw Object.assign(new Error('Invalid column name'), { driverError: { number: 207 } }); return normal(w, d); };
    await servicio.leer();
    expect([filas.map((f) => f.Hora), (await servicio.estado(1)).Error]).toEqual([[undefined, undefined], null]);
    repo.update = normal;
    await servicio.leer();
    expect(filas.map((f) => f.Hora)).toEqual(['08:26', '08:26']);
    expect(gastos.map((g) => g.Hora)).toEqual([undefined, '08:26']); // el anotado otro dia se queda sin hora
  });

  it('trae los correos antiguos adjuntos y los compara con lo registrado', async () => {
    const gasto = (Id: number, Monto: number, Fecha: Date, Descripcion: string) => ({ Id, UsuarioId: 1, Monto, Fecha, Descripcion, categoria: { Tipo: 'G', Nombre: 'Otros gastos' } });
    const otra = (id: string, dia: string, monto: string) => compra(id).replace('26 de diciembre', `${dia} de marzo`).replace('S/ 8.00', `S/ ${monto}`);
    const { servicio, gastos, filas } = montar([
      correo(), // ya habia llegado solo
      reenvio([correo(), otra('<1@x>', '10', '8.00'), otra('<2@x>', '12', '8.00'), otra('<3@x>', '15', '60.00'), otra('<4@x>', '20', '9.00'), correo({ id: '<malo@x>', auth: 'mx; dkim=fail' })]),
    ], [gasto(50, 8, new Date(2026, 2, 12), 'pan'), gasto(51, 10, new Date(2026, 3, 15), 'BODEGA DEMO 02/06')]);
    await servicio.leer();
    expect(filas).toHaveLength(5);
    // La del 12 es la anotada; la del 10 es otra; la de 60 ya entraba por cuotas
    expect(filas.map((f) => f.TransaccionId)).toEqual([undefined, 102, 50, 51, 103]);
    expect(gastos).toHaveLength(4);
    expect((await servicio.estado(1)).Anteriores).toEqual({ Nuevos: 4, Repetidos: 1, Gastos: 2, YaRegistrados: 2, SinComprobar: 1, Error: null });
    await servicio.leer();
    expect([filas.length, gastos.length]).toEqual([5, 4]);
  });

  it('un Yapeo o pago con QR es gasto de la cuenta, y no se confunde con el de otra persona', async () => {
    const yapeo = (id: string, a: string) => correo({ id, cuerpo: `<p>Monto enviado</p><p>S/ 5.00</p><p>Operación realizada</p><p>Pago con QR</p><p>Fecha y hora</p><p>26 de diciembre de 2026 - 01:20 PM</p><p>Enviado a</p><p>${a}</p><p>Destino</p><p>Yape</p><p>Desde</p><p>Cuenta de Ahorro</p><p>**** 5011</p>` });
    const gasto = (Id: number, dia: number, Descripcion: string) => ({ Id, UsuarioId: 1, Monto: 5, Fecha: new Date(2026, 11, dia), Descripcion, categoria: { Tipo: 'G', Nombre: 'Otros gastos' } });
    const { servicio, gastos, filas, tarjetas } = montar([yapeo('<1@x>', 'Rosa Prueba'), yapeo('<2@x>', 'Bodega Demo')], [gasto(50, 26, 'ELENA QUI'), gasto(51, 26, 'ROSA PRU')]);
    await servicio.leer();
    expect(filas.map((f) => f.TransaccionId)).toEqual([undefined, undefined]); // aun no se sabe de que tarjeta es la cuenta
    tarjetas.listar.mockResolvedValue([{ Id: 90, Tipo: 'D', Ultimos4: '3333', Cuentas: ['011'] }]);
    await servicio.leer();
    expect(filas.map((f) => f.TransaccionId)).toEqual([51, 102]);
    expect(gastos.slice(2)).toMatchObject([{ TarjetaId: 90, Monto: 5, Descripcion: 'BODEGA DEMO' }]);
  });

  it('cada yapeo se compara con el reporte de Yape ya importado', async () => {
    const yape = (id: string, a: string, dia = 28) => correo({ id, auth: 'mx; dkim=pass header.i=@yape.pe', cuerpo: `<p>Monto de Yapeo*</p><p>S/ 1.00</p><p>Fecha y Hora de la operación</p><p>${dia} diciembre 2026 - 01:20 p. m.</p><p>Celular del beneficiario</p><p>Nombre del beneficiario</p><p>${a}</p><p>Nº de operación</p><p>0123</p>` });
    const gasto = (Id: number, dia: number, Descripcion: string) => ({ Id, UsuarioId: 1, Monto: 1, Fecha: new Date(2026, 11, dia), Descripcion, categoria: { Tipo: 'G', Nombre: 'Otros gastos' } });
    const { servicio, gastos, filas, tarjetas } = montar(
      [yape('<1@x>', 'Rosa Pru*'), yape('<2@x>', 'Elena Qui*'), yape('<3@x>', 'Rosa Pru*', 29), yape('<4@x>', 'Rosa Pru*')],
      [gasto(50, 28, 'ELENA QUI'), gasto(51, 28, 'ROSA PRU'), gasto(52, 27, 'ELENA QUI')]);
    await servicio.leer();
    expect(filas.every((f) => f.Tarjeta === 'YAPE' && !f.TransaccionId)).toBe(true); // aun no hay billetera Yape
    tarjetas.listar.mockResolvedValue([{ Id: 5, Tipo: 'B', Banco: 'Yape' }]);
    await servicio.leer();
    expect(filas.map((f) => f.TransaccionId)).toEqual([51, 50, 103, 104]);
    expect(gastos.slice(3)).toMatchObject([{ TarjetaId: 5, Descripcion: 'ROSA PRU', Fecha: new Date(2026, 11, 29) }, { TarjetaId: 5 }]);
  });

  it('no trae lo anterior a enero de 2025', async () => {
    const { servicio, filas, gastos } = montar([reenvio([compra('<1@x>').replace('de 2026', 'de 2024'), compra('<2@x>').replace('de 2026', 'de 2025')])]);
    await servicio.leer();
    expect([filas.length, gastos.length, filas[0].Fecha]).toEqual([1, 1, '2025-12-26']);
  });

  it('no acepta adjuntos que no envio la propia persona', async () => {
    const dentro = [correo()];
    for (const falso of [
      reenvio(dentro, { de: 'otro@ejemplo.test' }), reenvio(dentro, { auth: 'mx; dkim=pass header.i=@malo.test; dmarc=fail header.from=ejemplo.test' }),
      reenvio(dentro, { extra: 'From: otro@malo.test' }),
    ]) {
      const { servicio, filas } = montar([falso]);
      await servicio.leer();
      expect(filas).toEqual([]);
      expect((await servicio.estado(1)).Anteriores?.Error).toMatch(/otra dirección/);
    }
  });

  it('sin el codigo en la direccion, los adjuntos son de quien los envio desde el correo de su cuenta', async () => {
    const corta = (o: object = {}) => reenvio([correo()], { para: BUZON, ...o });
    const { servicio, filas } = montar([corta()]);
    await servicio.leer();
    expect(filas).toMatchObject([{ UsuarioId: 1 }]);
    const { servicio: s2, filas: nada } = montar([
      corta({ de: 'nadie@ejemplo.test' }), corta({ de: 'espera@ejemplo.test' }), corta({ auth: 'mx; dkim=pass header.i=@malo.test' }),
      corta({ para: direccionDe(1, BUZON, SECRETO).replace('cf1-', 'cf2-') }), // un codigo falso no cuenta como olvidado
    ]);
    await s2.leer();
    expect(nada).toEqual([]);
  });

  it('un correo grande se baja entero solo si es de su dueño', async () => {
    const m = aMensaje(await simpleParser(reenvio([correo()])));
    expect([m.remitente, m.adjuntos.length]).toEqual(['ana@ejemplo.test', 1]);
    const { servicio, lector } = montar([]);
    await servicio.leer();
    const completo = (lector.recorrer.mock.calls[0] as unknown[])[2] as (x: typeof m) => Promise<boolean>;
    expect([await completo(m), await completo({ ...m, remitente: 'otro@ejemplo.test' })]).toEqual([true, false]);
  });

  it('una compra de una tarjeta que no esta en la app espera a que se agregue', async () => {
    const { servicio, gastos, filas, tarjetas } = montar([compra('<1@x>', 1, '9999')]);
    await servicio.leer();
    expect([gastos.length, filas[0].TransaccionId]).toEqual([0, undefined]);
    tarjetas.listar.mockResolvedValue([{ Id: 10, Tipo: 'C', Ultimos4: '2222', NumerosAnteriores: ['9999'] }]);
    await servicio.leer();
    expect(gastos).toMatchObject([{ TarjetaId: 10 }]);
  });

  it('muestra solo a su dueño el enlace de Gmail y los avisos que aun no sabe leer', async () => {
    const { servicio, filas } = montar([
      correo({ asunto: 'Realizaste un consumo', cuerpo: 'Total del consumo S/ 9.00', id: '<c@x>' }),
      correo({ asunto: 'Confirmacion de reenvio de Gmail', auth: 'mx; dkim=pass header.i=@google.com', cuerpo: 'Cancelar: https://mail-settings.google.com/mail/uf-%5Bno%5D-x<br>Confirmar: https://mail.google.com/mail/vf-%5Bsi%5D-Ab_9' }),
      correo({ asunto: 'falso', auth: 'mx; dkim=pass header.i=@malo.test', cuerpo: 'https://mail-settings.google.com/mail/vf-%5Bfalso%5D', id: '<d@x>' }),
    ]);
    await servicio.leer();
    expect(filas).toEqual([]);
    expect(await servicio.estado(1)).toMatchObject({ Enlace: 'https://mail.google.com/mail/vf-%5Bsi%5D-Ab_9', SinLeer: [{ Asunto: 'Realizaste un consumo' }], Error: null });
    expect(await servicio.estado(2)).toMatchObject({ Enlace: null, SinLeer: [] });
  });

  it('lee el Gmail de BUZON_* y, si falta, el de SMTP_*', () => {
    const buzon = (env: Record<string, string>) => new LectorService({ get: (k: string) => env[k] } as never).buzon;
    const smtp = { SMTP_HOST: 'smtp.gmail.com', SMTP_USER: 'envia@ejemplo.test', SMTP_PASSWORD: 'x' };
    expect([buzon({}), buzon(smtp), buzon({ ...smtp, SMTP_HOST: 'otro' })]).toEqual(['', 'envia@ejemplo.test', '']);
    expect([buzon({ ...smtp, BUZON_USER: BUZON, BUZON_PASSWORD: 'y' }), buzon({ ...smtp, BUZON_USER: BUZON })]).toEqual([BUZON, '']);
  });

  it('si la conexion se corta, vuelve a intentar; una clave rechazada no', async () => {
    const probar = async (fallos: object[]) => {
      const l = new LectorService({ get: () => '' } as never);
      const pasada = vi.spyOn(l as never as { pasada: () => Promise<void> }, 'pasada').mockResolvedValue();
      for (const e of fallos) pasada.mockRejectedValueOnce(Object.assign(new Error('Socket timeout'), e));
      const ok = await l.recorrer(new Set(), async () => {}, async () => false).then(() => true, () => false);
      return [ok, pasada.mock.calls.length];
    };
    expect(await probar([{ code: 'ETIMEOUT' }, {}])).toEqual([true, 3]);
    expect(await probar([{}, {}, {}, {}])).toEqual([false, 4]);
    expect(await probar([{ authenticationFailed: true }])).toEqual([false, 1]);
  });

  it('avisa apenas entra un correo y se reconecta si la conexion cae', async () => {
    vi.useFakeTimers();
    const conexiones: (EventEmitter & { falla?: boolean })[] = [];
    const l = new LectorService({ get: () => '' } as never);
    vi.spyOn(l as never as { cliente: () => unknown }, 'cliente').mockImplementation(() => {
      const c = Object.assign(new EventEmitter(), { connect: async () => { if (conexiones.length === 2) throw new Error('x'); }, mailboxOpen: async () => ({}), idle: () => new Promise(() => {}), close: () => {} });
      conexiones.push(c);
      return c;
    });
    const llego = vi.fn();
    const apagar = l.vigilar(llego);
    await vi.advanceTimersByTimeAsync(0);
    expect(llego).toHaveBeenCalledTimes(1); // al conectar, por lo que ya habia
    conexiones[0].emit('exists', { count: 2, prevCount: 1 });
    conexiones[0].emit('exists', { count: 1, prevCount: 2 }); // borrado
    expect(llego).toHaveBeenCalledTimes(2);
    conexiones[0].emit('close');
    await vi.advanceTimersByTimeAsync(5_000);
    expect([conexiones.length, llego.mock.calls.length]).toEqual([2, 2]); // la segunda no conecta
    await vi.advanceTimersByTimeAsync(10_000);
    expect([conexiones.length, llego.mock.calls.length]).toEqual([3, 3]);
    apagar();
    conexiones[2].emit('close');
    await vi.advanceTimersByTimeAsync(3_600_000);
    expect(conexiones).toHaveLength(3);
    vi.useRealTimers();
  });

  it('lo que entra durante una lectura se lee al terminar', async () => {
    const { servicio, lector } = montar([]);
    let soltar = () => {};
    lector.recorrer.mockImplementationOnce(() => new Promise<void>((ok) => { soltar = ok; }));
    const s = servicio as unknown as { alLlegar: () => void };
    s.alLlegar(); s.alLlegar(); s.alLlegar();
    expect(lector.recorrer).toHaveBeenCalledTimes(1);
    soltar();
    await vi.waitFor(() => expect(lector.recorrer).toHaveBeenCalledTimes(2));
  });

  it('sin 016 o con la clave mal, lo explica y el resto sigue', async () => {
    const { servicio, repo, lector } = montar([correo()]);
    const sinTabla = Object.assign(new Error('Invalid object name'), { number: 208 });
    repo.existsBy.mockRejectedValue(sinTabla);
    repo.find.mockRejectedValue(sinTabla);
    await servicio.leer();
    expect(await servicio.estado(1)).toMatchObject({ Movimientos: [], Error: NO_DISPONIBLE });
    repo.find.mockResolvedValue([]);
    lector.recorrer.mockRejectedValueOnce(Object.assign(new Error('x'), { authenticationFailed: true }));
    await servicio.leer();
    expect((await servicio.estado(1)).Error).toMatch(/No se pudo leer el correo de la app/);
  });
});
