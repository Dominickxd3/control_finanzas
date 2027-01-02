/* Reglas de los servicios con repositorios simulados: sin SQL Server. */
import 'reflect-metadata';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Repository } from 'typeorm';
import { NO_DISPONIBLE } from '../src/common/columna';
import { MetasAhorroService } from '../src/metas-ahorro/metas-ahorro.service';
import type { MetaAhorro } from '../src/metas-ahorro/entities/meta-ahorro.entity';
import { TransaccionesService } from '../src/transacciones/transacciones.service';
import type { Tarjeta } from '../src/tarjetas/entities/tarjeta.entity';
import type { Usuario } from '../src/usuarios/entities/usuario.entity';
import { UsuariosService } from '../src/usuarios/usuarios.service';
import { BoletasService } from '../src/boletas/boletas.service';
import { BoletaExtra, type Boleta } from '../src/boletas/entities/boleta.entity';
import { Transaccion } from '../src/transacciones/entities/transaccion.entity';

const sinColumna = () => Object.assign(new Error('Invalid column name'), { number: 207 });

describe('transacciones', () => {
  const manager = { save: vi.fn(async (_e: unknown, x: object) => ({ ...x, Id: 9 })), update: vi.fn(async (..._a: unknown[]) => {}), increment: vi.fn(async (..._a: unknown[]) => {}),
    find: vi.fn(async (..._a: unknown[]) => [{ Id: 1, Tipo: 'G' }, { Id: 3, Tipo: 'I' }]) };
  const tarjetas = {
    find: vi.fn(async (o: { where: { Id: { value: number[] }; UsuarioId: number } }) => (o.where.UsuarioId === 1 ? o.where.Id.value.map((Id) => ({ Id, Tipo: Id === 5 ? 'B' : 'D' })) : [])),
    existsBy: vi.fn(async (d: { UsuarioId: number }) => d.UsuarioId === 1),
  };
  const repo = {
    manager: { transaction: (f: (m: typeof manager) => unknown) => Promise.resolve(f(manager)) },
    create: vi.fn((x) => x),
    save: vi.fn(async (x) => x),
    countBy: vi.fn(async (w: { Id: { value: number[] } }) => w.Id.value.length),
    findOne: vi.fn(async () => ({ Id: 1 })),
    update: vi.fn(async (_donde: object, _datos: object) => ({ affected: 1 })),
  };
  const servicio = new TransaccionesService(repo as unknown as Repository<Transaccion>, tarjetas as unknown as Repository<Tarjeta>);

  it('guarda el dia elegido a medianoche local', async () => {
    for (const Fecha of ['2026-12-01', '2026-12-01T00:00:00.000Z']) {
      const { Fecha: f } = await servicio.crear(1, { CategoriaId: 1, Monto: 5, Fecha });
      expect([f.getFullYear(), f.getMonth(), f.getDate(), f.getHours()]).toEqual([2026, 11, 1, 0]);
    }
  });

  it('anota la tarjeta solo si es del usuario', async () => {
    const gasto = { CategoriaId: 1, Monto: 5, Fecha: '2026-12-01', TarjetaId: 4 };
    await servicio.crear(1, gasto);
    expect(manager.update.mock.lastCall!.slice(1)).toEqual([{ Id: 9, UsuarioId: 1 }, { TarjetaId: 4 }]);
    manager.save.mockClear();
    await expect(servicio.crear(2, gasto)).rejects.toThrow('Tarjeta no encontrada');
    await expect(servicio.actualizar(2, 1, { TarjetaId: 4 })).rejects.toThrow('Tarjeta no encontrada');
    expect(manager.save).not.toHaveBeenCalled();
    manager.update.mockRejectedValueOnce(sinColumna());
    await expect(servicio.crear(1, gasto)).rejects.toThrow(NO_DISPONIBLE);
    await servicio.actualizar(1, 1, { TarjetaId: null });
    expect(repo.update.mock.lastCall![1]).toEqual({ TarjetaId: null });
  });

  it('el mismo estado de cuenta enviado varias veces a la vez se guarda una vez; otro distinto, tambien', async () => {
    manager.save.mockClear();
    const lote = (Monto: number) => ({ TarjetaId: 4, Movimientos: [{ CategoriaId: 1, Monto, Fecha: '2026-12-03' }] });
    manager.save.mockResolvedValueOnce([{ Id: 31 }] as never).mockResolvedValueOnce([{ Id: 32 }] as never).mockResolvedValueOnce([{ Id: 33 }] as never);
    const r = await Promise.all([lote(41), lote(41), lote(41), lote(42)].map((l) => servicio.importar(1, l)));
    expect(r.map((x) => x.Ids)).toEqual([[31], [31], [31], [32]]);
    repo.countBy.mockResolvedValueOnce(0); // los elimino y los sube de nuevo
    expect((await servicio.importar(1, lote(41))).Ids).toEqual([33]);
    expect(manager.save).toHaveBeenCalledTimes(3);
  });

  it('importa los gastos en una sola transaccion y solo a una tarjeta propia', async () => {
    const Movimientos = [1, 2].map((Monto) => ({ CategoriaId: 1, Monto, Fecha: '2026-12-01' }));
    manager.save.mockResolvedValueOnce([{ Id: 7 }, { Id: 8 }] as never);
    expect(await servicio.importar(1, { TarjetaId: 4, Movimientos })).toEqual({ guardados: 2, Ids: [7, 8] });
    expect(manager.save.mock.lastCall![1]).toMatchObject([{ UsuarioId: 1, Monto: 1 }, { UsuarioId: 1, Monto: 2 }]);
    expect(manager.update.mock.lastCall![1]).toMatchObject({ Id: { value: [7, 8] }, UsuarioId: 1 });
    await expect(servicio.importar(2, { TarjetaId: 4, Movimientos })).rejects.toThrow('Tarjeta no encontrada');
    expect(manager.increment).not.toHaveBeenCalled();
    // El segundo se pago con una billetera: va a ella y su saldo anotado no cambia
    manager.save.mockResolvedValueOnce([{ Id: 7 }, { Id: 8 }] as never);
    manager.update.mockClear();
    await servicio.importar(1, { TarjetaId: 4, Movimientos: [Movimientos[0], { ...Movimientos[1], TarjetaId: 5 }] });
    expect(manager.update.mock.calls.map((c) => c.slice(1))).toMatchObject([[{ Id: { value: [7] } }, { TarjetaId: 4 }], [{ Id: { value: [8] } }, { TarjetaId: 5 }]]);
    expect(manager.increment.mock.calls[0].slice(1)).toMatchObject([{ Id: 5, UsuarioId: 1 }, 'Fondos', 2]);
  });

  it('importa ingresos y devoluciones: solo los gastos y devoluciones compensan el saldo', async () => {
    const mov = (CategoriaId: number, Monto: number) => ({ CategoriaId, Monto, Fecha: '2026-12-01' });
    manager.save.mockResolvedValueOnce([{ Id: 7 }, { Id: 8 }, { Id: 9 }] as never);
    manager.increment.mockClear();
    await servicio.importar(1, { TarjetaId: 5, Movimientos: [mov(1, 10), mov(1, -4), mov(3, 100)] });
    expect(manager.increment.mock.calls.map((c) => c.slice(2))).toEqual([['Fondos', 6]]);
    manager.save.mockClear();
    await expect(servicio.importar(1, { TarjetaId: 5, Movimientos: [mov(3, -4)] })).rejects.toThrow('categoria de gasto');
    expect(manager.save).not.toHaveBeenCalled();
    // Sin el 014 la base la rechaza: se dice que script falta
    manager.save.mockRejectedValueOnce(Object.assign(new Error('CHECK'), { number: 547 }));
    await expect(servicio.importar(1, { TarjetaId: 5, Movimientos: [mov(1, -4)] })).rejects.toThrow(NO_DISPONIBLE);
    repo.findOne.mockResolvedValueOnce({ Id: 1, Monto: 5, CategoriaId: 3, categoria: { Tipo: 'I' } } as never);
    await expect(servicio.actualizar(1, 1, { Monto: -5 })).rejects.toThrow('categoria de gasto');
  });

  it('retira o pasa a otra tarjeta solo lo del usuario, sin cambiar el saldo de una billetera', async () => {
    const m = {
      find: vi.fn(async (_e: unknown, o: { where: { Tipo?: string; UsuarioId: number } }): Promise<object[]> =>
        o.where.UsuarioId !== 1 ? [] : o.where.Tipo === 'B' ? [{ Id: 5 }] : [{ Id: 7, Monto: 10, TarjetaId: 4 }, { Id: 8, Monto: 2.1, TarjetaId: 5 }, { Id: 9, Monto: 1.2, TarjetaId: 5 }, { Id: 10, Monto: 50, TarjetaId: 5, categoria: { Tipo: 'I' } }]),
      delete: vi.fn(async (..._a: unknown[]) => ({})), update: vi.fn(async (..._a: unknown[]) => ({})), decrement: vi.fn(async (..._a: unknown[]) => ({})),
    };
    const r = { manager: { transaction: (f: (x: typeof m) => unknown) => Promise.resolve(f(m)) } };
    const s = new TransaccionesService(r as unknown as Repository<Transaccion>, tarjetas as unknown as Repository<Tarjeta>);
    expect(await s.retirar(1, [7, 8, 9, 10, 99])).toEqual({ retirados: 4 });
    expect(m.delete.mock.lastCall![1]).toMatchObject({ Id: { value: [7, 8, 9, 10] }, UsuarioId: 1 });
    expect(m.decrement.mock.calls.map((c) => c.slice(1))).toMatchObject([[{ Id: 5, UsuarioId: 1 }, 'Fondos', 3.3]]);
    expect(await s.mover(1, { Ids: [7, 8, 9, 10], TarjetaId: 6 })).toEqual({ movidos: 4 });
    expect(m.update.mock.lastCall!.slice(1)).toMatchObject([{ Id: { value: [7, 8, 9, 10] }, UsuarioId: 1 }, { TarjetaId: 6 }]);
    m.delete.mockClear();
    expect(await s.retirar(2, [7])).toEqual({ retirados: 0 });
    await expect(s.mover(2, { Ids: [7], TarjetaId: 6 })).rejects.toThrow('Tarjeta no encontrada');
    expect(m.delete).not.toHaveBeenCalled();
  });

  it('clasifica solo los gastos del usuario y en una categoria de gasto', async () => {
    const m = {
      findOneBy: vi.fn(async (_e: unknown, { Id }: { Id: number }) => ({ Id, Tipo: Id === 1 ? 'I' : 'G' })),
      find: vi.fn(async () => [{ Id: 7 }, { Id: 8 }]), update: vi.fn(),
    };
    const r = { manager: { transaction: (f: (x: typeof m) => unknown) => Promise.resolve().then(() => f(m)) } };
    const s = new TransaccionesService(r as unknown as Repository<Transaccion>, {} as unknown as Repository<Tarjeta>);
    await expect(s.clasificar(1, { Ids: [7], CategoriaId: 1 })).rejects.toThrow('categoria de gasto');
    expect(m.update).not.toHaveBeenCalled();
    expect(await s.clasificar(1, { Ids: [7, 8, 99], CategoriaId: 4, Motivo: 'Almuerzo' })).toEqual({ clasificados: 2 });
    expect(m.find.mock.lastCall).toMatchObject([Transaccion, { where: { UsuarioId: 1, categoria: { Tipo: 'G' } } }]);
    expect(m.update.mock.calls.map((c) => c.slice(1))).toMatchObject([
      [{ Id: { value: [7, 8] }, UsuarioId: 1 }, { CategoriaId: 4 }],
      [{ Id: { value: [7, 8] }, UsuarioId: 1, Motivo: { type: 'isNull' } }, { Motivo: 'Almuerzo' }],
    ]);
  });

  it('una descripcion vacia la borra; si no viene, no la toca', async () => {
    await servicio.actualizar(1, 1, { Descripcion: '' });
    expect(repo.update.mock.lastCall![1]).toEqual({ Descripcion: null });
    await servicio.actualizar(1, 1, { Monto: 9 });
    expect(repo.update.mock.lastCall![1]).toEqual({ Monto: 9 });
  });

  it('guarda el motivo aparte de la descripcion y avisa si falta su columna', async () => {
    await servicio.actualizar(1, 1, { Motivo: 'Almuerzo' });
    expect(repo.update.mock.lastCall![1]).toEqual({ Motivo: 'Almuerzo' });
    await servicio.actualizar(1, 1, { Motivo: '' });
    expect(repo.update.mock.lastCall![1]).toEqual({ Motivo: null });
    await servicio.crear(1, { CategoriaId: 1, Monto: 5, Fecha: '2026-12-01', Motivo: 'Almuerzo' });
    expect(manager.update.mock.lastCall!.slice(1)).toEqual([{ Id: 9, UsuarioId: 1 }, { Motivo: 'Almuerzo' }]);
    repo.update.mockRejectedValueOnce(sinColumna());
    await expect(servicio.actualizar(1, 1, { Motivo: 'Almuerzo' })).rejects.toThrow(NO_DISPONIBLE);
  });

  it('guarda la hora escrita a mano; "" la quita y sin su columna avisa que script falta', async () => {
    await servicio.actualizar(1, 1, { Hora: '19:30' });
    expect(repo.update.mock.lastCall![1]).toEqual({ Hora: '19:30' });
    await servicio.actualizar(1, 1, { Hora: '' });
    expect(repo.update.mock.lastCall![1]).toEqual({ Hora: null });
    repo.update.mockRejectedValueOnce(Object.assign(new Error("Invalid column name 'Hora'."), { number: 207 }));
    await expect(servicio.actualizar(1, 1, { Hora: '19:30', Motivo: 'Cena' })).rejects.toThrow(NO_DISPONIBLE);
    // Al crear, si no se puede anotar la hora el gasto queda igual
    repo.update.mockRejectedValueOnce(sinColumna());
    await servicio.crear(1, { CategoriaId: 1, Monto: 5, Fecha: '2026-12-01', Hora: '19:30' });
    expect(repo.update.mock.lastCall!.slice(1)).toEqual([{ Hora: '19:30' }]);
  });

  it('sin la columna del motivo se listan igual, con su tarjeta', async () => {
    const pedidas: unknown[] = [];
    let falta = 't.Motivo';
    const qb = { innerJoinAndSelect: () => qb, where: () => qb, orderBy: () => qb, clone: () => qb,
      addSelect: (c: string[]) => ({ getMany: async () => { pedidas.push(c); if (c.includes(falta)) throw sinColumna(); return [{ Id: 1, TarjetaId: 5 }]; } }) };
    const s = new TransaccionesService({ createQueryBuilder: () => qb } as unknown as Repository<Transaccion>, tarjetas as unknown as Repository<Tarjeta>);
    expect(await s.listar(1, {})).toEqual([{ Id: 1, TarjetaId: 5 }]);
    expect(pedidas).toEqual([['t.TarjetaId', 't.Motivo', 't.Hora'], ['t.TarjetaId', 't.Motivo'], ['t.TarjetaId']]);
    falta = 't.Hora'; // sin la hora no se pierde el motivo
    pedidas.length = 0;
    await s.listar(1, {});
    expect(pedidas).toHaveLength(2);
  });

  it('completa la hora solo en lo del usuario que no la tiene, y sin su columna no falla', async () => {
    const update = vi.fn(async (..._a: unknown[]) => ({ affected: 1 }));
    const s = new TransaccionesService({ update } as unknown as Repository<Transaccion>, tarjetas as unknown as Repository<Tarjeta>);
    expect(await s.anotarHoras(1, [{ Id: 7, Hora: '13:20' }, { Id: 8, Hora: '09:00' }, { Id: 9, Hora: '13:20' }])).toEqual({ anotadas: 2 });
    expect(update.mock.calls).toMatchObject([[{ Id: { value: [7, 9] }, UsuarioId: 1, Hora: { type: 'isNull' } }, { Hora: '13:20' }], [{ Id: { value: [8] } }, { Hora: '09:00' }]]);
    update.mockRejectedValueOnce(sinColumna());
    expect(await s.anotarHoras(1, [{ Id: 7, Hora: '13:20' }])).toEqual({ anotadas: 0 });
  });
});

describe('plan del mes', () => {
  const hoy = new Date(2026, 11, 28);
  const fila = { IngresoMensual: 1700, GastoMensual: 1000, Descuentos: '[{"Nombre":"AFP","Monto":221}]', IngresoMes: 1600, MesIngreso: '2026-12' };
  const repo = { findOne: vi.fn(async (): Promise<object> => fila), update: vi.fn(async (_d: object, _x: object) => {}) };
  const boletas = { findOneBy: vi.fn(async (): Promise<object | null> => null), find: vi.fn(async (_o: object): Promise<object[]> => []) };
  const servicio = new UsuariosService(repo as unknown as Repository<Usuario>, boletas as unknown as Repository<Boleta>);

  it('la boleta del mes manda sobre el ajuste y el sueldo del plan', async () => {
    boletas.findOneBy.mockResolvedValueOnce({ Ingresos: 2100, Descuentos: '[{"Nombre":"AFP","Monto":327.4}]' });
    expect(await servicio.planMensual(1, hoy)).toMatchObject({ Sueldo: 1700, Boleta: 1772.6, Ingreso: 1772.6 });
    expect(boletas.findOneBy).toHaveBeenLastCalledWith({ UsuarioId: 1, Mes: '2026-12' });
    boletas.findOneBy.mockRejectedValueOnce(sinColumna());
    expect((await servicio.planMensual(1, hoy)).Ingreso).toBe(1600);
  });

  it('quien no fijo un plan tiene el promedio de sus boletas; lo que fijo la persona manda', async () => {
    const ultima = { Mes: '2026-11', Ingresos: 2000, Descuentos: '[{"Nombre":"AFP aporte","Monto":200},{"Nombre":"Tardanzas","Monto":15},{"Nombre":"Anticipo","Monto":500,"Adelanto":true}]' };
    const sinPlan = { IngresoMensual: null, GastoMensual: null, Descuentos: null, IngresoMes: null, MesIngreso: null };
    const antes = { Mes: '2026-10', Ingresos: 1600, Descuentos: '[{"Nombre":"AFP aporte","Monto":160}]' };
    boletas.find.mockResolvedValue([ultima, antes]);
    expect(await servicio.planMensual(1, hoy)).not.toHaveProperty('DeBoleta');
    expect(boletas.find).not.toHaveBeenCalled();
    repo.findOne.mockResolvedValueOnce(sinPlan);
    expect(await servicio.planMensual(1, hoy)).toEqual({ Sueldo: 1800, Descuentos: [{ Nombre: 'AFP aporte', Monto: 180 }, { Nombre: 'Otros descuentos', Monto: 7.5 }], IngresoMes: null, Boleta: null, Ingreso: 1612.5, Gasto: null, DeBoletas: 2 });
    repo.findOne.mockResolvedValueOnce(sinPlan);
    expect((await servicio.planMensual(1, new Date(2027, 7, 1))).Ingreso).toBeNull(); // ya es muy antigua
    boletas.find.mockResolvedValue([]);
  });

  it('usa el ajuste solo en su mes; despues vuelve al neto', async () => {
    expect((await servicio.planMensual(1, hoy)).Ingreso).toBe(1600);
    expect(await servicio.planMensual(1, new Date(2027, 0, 1))).toMatchObject({ Sueldo: 1700, IngresoMes: null, Ingreso: 1479 });
  });

  it('sin el script 007 conserva lo basico y avisa si hace falta', async () => {
    repo.findOne.mockRejectedValueOnce(sinColumna()).mockResolvedValueOnce({ IngresoMensual: 1700, GastoMensual: null });
    expect(await servicio.planMensual(1, hoy)).toEqual({ Sueldo: 1700, Descuentos: [], IngresoMes: null, Boleta: null, Ingreso: 1700, Gasto: null });
    repo.update.mockRejectedValueOnce(sinColumna());
    await servicio.guardarPlanMensual(1, { Sueldo: 1700, Descuentos: [] }, hoy);
    expect(repo.update.mock.lastCall![1]).toEqual({ IngresoMensual: 1700, GastoMensual: null });
    repo.update.mockRejectedValueOnce(sinColumna());
    await expect(servicio.guardarPlanMensual(1, { Sueldo: 1700, Descuentos: [], IngresoMes: 1600 }, hoy)).rejects.toThrow(NO_DISPONIBLE);
  });
});

describe('boletas', () => {
  const m = {
    update: vi.fn(async (..._a: unknown[]) => ({ affected: 1 })),
    insert: vi.fn(async (..._a: unknown[]) => {}),
    delete: vi.fn(async (..._a: unknown[]) => ({ affected: 1 })),
    findOneBy: vi.fn(async () => ({ Id: 3 })),
    create: vi.fn((_e: unknown, x: object) => x),
    save: vi.fn(async (_e: unknown, x: object) => ({ ...x, Id: 50 })),
  };
  const repo = {
    manager: {
      transaction: async (f: (x: typeof m) => unknown) => f(m),
      find: vi.fn(async (): Promise<object[]> => []),
      findOne: vi.fn(async (): Promise<object | null> => null),
    },
    find: vi.fn(async (): Promise<object[]> => [{ UsuarioId: 1, Mes: '2026-12', Ingresos: 1700, Descuentos: '[{"Nombre":"AFP","Monto":221}]', TransaccionId: 50 }]),
    findOne: vi.fn(async (): Promise<object | null> => null),
  };
  const servicio = new BoletasService(repo as unknown as Repository<Boleta>);
  const dto = { Mes: '2026-12', Ingresos: 1700, Descuentos: [{ Nombre: 'AFP', Monto: 221 }] };
  beforeEach(() => vi.clearAllMocks());

  it('registra el neto como un solo ingreso y lo corrige con la boleta', async () => {
    expect(await servicio.listar(1)).toEqual([{ ...dto, Tipo: 'M', Neto: 1479, TransaccionId: 50 }]);
    m.update.mockResolvedValueOnce({ affected: 0 }); // boleta nueva
    await servicio.guardar(1, { ...dto, FechaIngreso: '2026-12-29' });
    expect(m.insert).toHaveBeenCalledTimes(1);
    expect(m.save.mock.lastCall![1]).toEqual({ UsuarioId: 1, CategoriaId: 3, Monto: 1479, Fecha: new Date(2026, 11, 29), Descripcion: 'Sueldo según boleta 12/2026' });
    expect(m.update.mock.lastCall![2]).toEqual({ TransaccionId: 50 });

    repo.findOne.mockResolvedValueOnce({ TransaccionId: 50 });
    await servicio.guardar(1, { ...dto, Ingresos: 1800, FechaIngreso: '2026-12-30' });
    expect(m.save).toHaveBeenCalledTimes(1); // no crea otro
    expect(m.update.mock.lastCall!.slice(1)).toEqual([{ Id: 50, UsuarioId: 1 }, { Monto: 1579, Fecha: new Date(2026, 11, 30) }]);
  });

  it('la misma boleta desde varias ventanas a la vez crea un solo ingreso', async () => {
    let guardada: object | null = null;
    repo.findOne.mockImplementation(async () => guardada);
    m.update.mockImplementation(async (..._a: unknown[]) => { const d = _a[2] as { TransaccionId?: number }; if (d.TransaccionId) guardada = d; return { affected: 1 }; });
    await Promise.all([1, 2, 3, 4].map(() => servicio.guardar(1, { ...dto, FechaIngreso: '2026-12-29' })));
    expect(m.save).toHaveBeenCalledTimes(1);
    repo.findOne.mockImplementation(async () => null);
    m.update.mockImplementation(async () => ({ affected: 1 }));
  });

  it('sin fecha retira su ingreso; al eliminarla tambien, siempre del usuario', async () => {
    await servicio.guardar(1, dto);
    expect(m.delete).not.toHaveBeenCalled();
    repo.findOne.mockResolvedValue({ TransaccionId: 50 });
    await servicio.guardar(1, dto);
    expect(m.delete.mock.lastCall![1]).toEqual({ Id: 50, UsuarioId: 1 });
    await servicio.eliminar(1, '2026-12');
    expect(m.delete).toHaveBeenCalledTimes(3);
    m.delete.mockResolvedValueOnce({ affected: 0 });
    await expect(servicio.eliminar(1, '2020-01')).rejects.toThrow('no encontrada');
    repo.findOne.mockResolvedValue(null);
  });

  it('los adelantos son ingresos aparte: no se repiten ni se pierden', async () => {
    const adelanto = { Nombre: 'Anticipo de sueldo', Monto: 700, Adelanto: true as const };
    const con = { Mes: '2026-11', Ingresos: 2700, Descuentos: [{ Nombre: 'AFP', Monto: 382.49 }, { ...adelanto, Fecha: '2026-11-15' }] };
    m.update.mockResolvedValueOnce({ affected: 0 }).mockResolvedValueOnce({ affected: 1 }).mockResolvedValueOnce({ affected: 0 });
    await servicio.guardar(1, { ...con, FechaIngreso: '2026-11-30' });
    expect((m.insert.mock.lastCall![1] as { Descuentos: string }).Descuentos).toBe(JSON.stringify([con.Descuentos[0], adelanto]));
    expect(m.save.mock.calls.map((c) => c[1])).toMatchObject([
      { Monto: 1617.51, Descripcion: 'Sueldo según boleta 11/2026' }, { Monto: 700, Fecha: new Date(2026, 10, 15), Descripcion: 'Anticipo de sueldo según boleta 11/2026' },
    ]);
    repo.find.mockResolvedValueOnce([{ UsuarioId: 1, Mes: '2026-11', Ingresos: 2700, Descuentos: JSON.stringify([con.Descuentos[0], adelanto]), TransaccionId: 50 }]);
    expect((await servicio.listar(1))[0].Neto).toBe(2317.51); // lo adelantado tambien lo recibio

    const suyo = { UsuarioId: 1, Descripcion: 'Anticipo de sueldo según boleta 11/2026' };
    m.save.mockClear();
    repo.findOne.mockResolvedValue({ TransaccionId: 50, Descuentos: JSON.stringify([adelanto]) });
    await servicio.guardar(1, { ...con, FechaIngreso: '2026-11-30' });
    expect(m.save).not.toHaveBeenCalled(); // corrige los que ya estaban
    expect(m.update.mock.lastCall!.slice(1)).toEqual([suyo, { Monto: 700, Fecha: new Date(2026, 10, 15) }]);
    await servicio.guardar(1, { ...con, Descuentos: [adelanto], FechaIngreso: '2026-11-30' });
    expect(m.delete.mock.calls.map((c) => c[1])).toEqual([suyo]);
    await servicio.eliminar(1, '2026-11');
    expect(m.delete.mock.lastCall![1]).toEqual(suyo);
    repo.findOne.mockResolvedValue(null);
  });

  it('gratificacion y CTS: tabla y categoria propias, sin tocar la mensual del mismo mes', async () => {
    const extra = { Tipo: 'G' as const, Mes: '2026-12', Ingresos: 1853, Descuentos: [] };
    m.update.mockResolvedValueOnce({ affected: 0 });
    await servicio.guardar(1, { ...extra, FechaIngreso: '2026-12-15' });
    expect(m.insert).toHaveBeenCalledWith(BoletaExtra, { UsuarioId: 1, Mes: '2026-12', Tipo: 'G', Ingresos: 1853, Descuentos: '[]' });
    expect(m.findOneBy.mock.lastCall!.at(-1)).toEqual({ Nombre: 'Gratificacion', Tipo: 'I' });
    expect(m.save.mock.lastCall![1]).toMatchObject({ Monto: 1853, Descripcion: 'Gratificación según boleta 12/2026' });
    repo.manager.findOne.mockResolvedValueOnce({ TransaccionId: 50 });
    await servicio.eliminar(1, '2026-12', 'C');
    expect(m.delete.mock.calls).toEqual([[BoletaExtra, { UsuarioId: 1, Mes: '2026-12', Tipo: 'C' }], [expect.anything(), { Id: 50, UsuarioId: 1 }]]);

    repo.manager.find.mockResolvedValueOnce([{ ...extra, Descuentos: '[]' }]);
    expect((await servicio.listar(1)).map((b) => b.Tipo)).toEqual(['M', 'G']);
    // Sin el script 013 las mensuales siguen igual y al guardar se dice cual falta
    repo.manager.find.mockRejectedValueOnce(sinColumna());
    expect(await servicio.listar(1)).toHaveLength(1);
    repo.manager.findOne.mockRejectedValueOnce(sinColumna());
    await expect(servicio.guardar(1, extra)).rejects.toThrow(NO_DISPONIBLE);
  });

  it('indica que script falta y sin el 009 sigue guardando la boleta', async () => {
    repo.find.mockRejectedValueOnce(sinColumna());
    expect(await servicio.listar(1)).toHaveLength(1);
    repo.find.mockRejectedValueOnce(sinColumna()).mockRejectedValueOnce(sinColumna());
    await expect(servicio.listar(1)).rejects.toThrow(NO_DISPONIBLE);
    repo.findOne.mockRejectedValueOnce(sinColumna());
    await servicio.guardar(1, dto);
    repo.findOne.mockRejectedValueOnce(sinColumna());
    expect(await servicio.guardar(1, { ...dto, FechaIngreso: '2026-12-29' })).toMatchObject({ pendiente: true });
    expect(m.save).not.toHaveBeenCalled(); // la boleta si, el ingreso no
  });
});

describe('abonos', () => {
  const repo = {
    increment: vi.fn(async () => ({ affected: 1 })),
    findOne: vi.fn(async () => ({ Id: 7, MontoActual: 150, MontoObjetivo: 200 })),
  };
  const servicio = new MetasAhorroService(repo as unknown as Repository<MetaAhorro>);

  it('incrementa en la base, solo en la meta del usuario', async () => {
    expect(await servicio.abonar(3, 7, 50)).toMatchObject({ MontoActual: 150, Progreso: 75 });
    expect(repo.increment).toHaveBeenCalledWith({ Id: 7, UsuarioId: 3 }, 'MontoActual', 50);
  });

  it('responde 404 si la meta no es del usuario', async () => {
    repo.increment.mockResolvedValueOnce({ affected: 0 });
    await expect(servicio.abonar(4, 7, 50)).rejects.toThrow('no encontrada');
  });
});
