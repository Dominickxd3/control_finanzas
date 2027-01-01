/* Estados de cuenta guardados en la base: datos inventados, sin base. */
import 'reflect-metadata';
import { describe, expect, it } from 'vitest';
import { estadoTarjetaSchema } from '@cf/shared';
import { NO_DISPONIBLE } from '../src/common/columna';
import { EstadoTarjeta } from '../src/tarjetas/entities/estado-tarjeta.entity';
import { cierresDe, EstadosTarjetaService } from '../src/tarjetas/estados-tarjeta.service';
import { cicloDe } from '../src/telegram/mensajes';

type Fila = Record<string, unknown> & { TarjetaId: number };
function armar(falta = false) {
  let [estados, pagos]: Fila[][] = [[], []];
  const sinTabla = () => Promise.reject(Object.assign(new Error('sql'), { number: 208 }));
  const tarjetas = [{ Id: 1, UsuarioId: 1, Tipo: 'C' }, { Id: 2, UsuarioId: 1, Tipo: 'D' }, { Id: 3, UsuarioId: 2, Tipo: 'C' }];
  const m = {
    delete: async (e: unknown, w: { TarjetaId: number }) => { if (falta) return sinTabla(); if (e === EstadoTarjeta) estados = estados.filter((x) => x.TarjetaId !== w.TarjetaId); else pagos = pagos.filter((x) => x.TarjetaId !== w.TarjetaId); },
    create: (_e: unknown, d: Fila) => d,
    save: async (e: unknown, l: Fila[]) => void (e === EstadoTarjeta ? estados : pagos).push(...l),
  };
  const repo = (filas: () => Fila[]) => ({ find: async (o: { where: { TarjetaId: { value: number[] } } }) => (falta ? sinTabla() : filas().filter((f) => o.where.TarjetaId.value.includes(f.TarjetaId))), manager: { transaction: async (f: (x: typeof m) => unknown) => f(m) } });
  const suyas = {
    find: async (o: { where: { UsuarioId: number } }) => tarjetas.filter((t) => t.UsuarioId === o.where.UsuarioId && t.Tipo === 'C'),
    existsBy: async (w: { Id: number; UsuarioId: number; Tipo: string }) => tarjetas.some((t) => t.Id === w.Id && t.UsuarioId === w.UsuarioId && t.Tipo === w.Tipo),
  };
  const deEstados = repo(() => estados);
  return { servicio: new EstadosTarjetaService(...([suyas, deEstados, repo(() => pagos)] as unknown as ConstructorParameters<typeof EstadosTarjetaService>)), deEstados: deEstados as never };
}
const dto = { cierres: [{ hasta: '2026-11-25', total: 2000 }, { hasta: '2026-12-27', total: 1500, utilizada: 2300, descontados: [1200, 800] }], pagos: [{ Fecha: '2026-11-28', Monto: 800 }] };

describe('estados de cuenta en la base', () => {
  it('guarda todos los cierres y los devuelve igual', async () => {
    const { servicio } = armar();
    await servicio.guardar(1, 1, dto);
    await servicio.guardar(1, 1, dto); // repetirlo no duplica
    expect(await servicio.listar(1)).toEqual({ Disponible: true, Tarjetas: { 1: dto } });
  });
  it('cada persona ve y cambia solo lo suyo, y solo en credito', async () => {
    const { servicio } = armar();
    await servicio.guardar(1, 1, dto);
    expect((await servicio.listar(2)).Tarjetas).toEqual({});
    await expect(servicio.guardar(2, 1, dto)).rejects.toThrow('no encontrada');
    await expect(servicio.guardar(1, 2, dto)).rejects.toThrow('no encontrada');
  });
  it('sin el script la web sigue con lo de su navegador', async () => {
    const { servicio, deEstados } = armar(true);
    expect(await servicio.listar(1)).toEqual({ Disponible: false, Tarjetas: {} });
    expect(await cierresDe(deEstados, [1])).toEqual({});
    await expect(servicio.guardar(1, 1, dto)).rejects.toThrow(NO_DISPONIBLE);
  });
  it('rechaza datos imposibles', () => {
    const valido = (d: object) => estadoTarjetaSchema.safeParse(d).success;
    expect(valido(dto)).toBe(true);
    expect(valido({ ...dto, cierres: [dto.cierres[0], dto.cierres[0]] })).toBe(false);
    expect(valido({ ...dto, pagos: [{ Fecha: '28/11/2026', Monto: 1 }] })).toBe(false);
    expect(valido({ ...dto, pagos: [{ Fecha: '2026-11-28', Monto: -5 }] })).toBe(false);
  });
  it('el ciclo del bot usa el cierre real y, sin el, el dia de corte', () => {
    const t = { Tipo: 'C', DiaCorte: 25, DiaPago: 20 };
    const [dia, hoy] = [new Date(2026, 11, 26), new Date(2027, 0, 1)];
    expect(cicloDe(t, dia, hoy)).toMatchObject({ desde: '2026-12-26', hasta: '2027-01-25' });
    expect(cicloDe({ ...t, Cierres: [{ hasta: '2026-12-27', total: 1500 }] }, dia, hoy)).toMatchObject({ desde: '2026-11-26', hasta: '2026-12-27', vence: '2027-01-20' });
  });
});
