/* El banco cambia una tarjeta por otra: datos inventados, sin base. */
import 'reflect-metadata';
import { describe, expect, it } from 'vitest';
import { NO_DISPONIBLE } from '../src/common/columna';
import { TarjetaCambio } from '../src/tarjetas/entities/tarjeta-cambio.entity';
import { TarjetasService } from '../src/tarjetas/tarjetas.service';

type Fila = Record<string, unknown> & { Id: number };
function armar(falta = false) {
  const base = { Tipo: 'C', Banco: 'BCP', Marca: 'VISA', LineaCredito: 1000, DiaCorte: 25, DiaPago: 20, NumerosAnteriores: ['3333'] };
  const tarjetas: Fila[] = [{ ...base, Id: 1, UsuarioId: 1, Alias: 'CLASICA', Ultimos4: '1111' }, { ...base, Id: 2, UsuarioId: 1, Alias: 'DORADA', Ultimos4: '2222' }, { ...base, Id: 3, UsuarioId: 2, Alias: 'AJENA', Ultimos4: '4444' }];
  const cambios: Fila[] = [];
  const sinTabla = () => Promise.reject(Object.assign(new Error('sql'), { number: 208 }));
  const m = {
    insert: async (_e: unknown, c: object) => (falta ? sinTabla() : void cambios.push({ ...c, Id: cambios.length + 1 })),
    update: async (_e: unknown, w: { Id: number }, d: object) => void Object.assign(tarjetas.find((t) => t.Id === w.Id)!, d),
    delete: async (e: unknown, w: { Id: number }) => { expect(e).toBe(TarjetaCambio); cambios.splice(cambios.findIndex((c) => c.Id === w.Id), 1); },
  };
  const repo = { find: async (o: { where: { UsuarioId: number } }) => tarjetas.filter((t) => t.UsuarioId === o.where.UsuarioId).map((t) => ({ ...t })), manager: { transaction: (f: (x: typeof m) => unknown) => Promise.resolve(f(m)) } };
  const servicio = new TarjetasService(...([repo, { find: async () => (falta ? sinTabla() : [...cambios].reverse()) }, { find: async () => (falta ? sinTabla() : []) }] as unknown as ConstructorParameters<typeof TarjetasService>));
  return { tarjetas, cambios, servicio };
}
const nueva = { Alias: 'PLATINUM', Ultimos4: '9999', Marca: 'VISA' as const, LineaCredito: 5000, DiaCorte: 10, DiaPago: 5, Fecha: '2026-01-15' };

describe('cambio de tarjeta', () => {
  it('es la misma tarjeta, guarda como era y reconoce el numero anterior', async () => {
    const { tarjetas, servicio } = armar();
    await servicio.cambiar(1, 1, nueva);
    expect(tarjetas).toHaveLength(3);
    expect(tarjetas[0]).toMatchObject({ Id: 1, Alias: 'PLATINUM', Ultimos4: '9999', LineaCredito: 5000, DiaCorte: 10, NumerosAnteriores: ['3333', '1111'] });
    expect((await servicio.listar(1))[0]).toMatchObject({ Cambios: [{ Alias: 'CLASICA', Ultimos4: '1111', LineaCredito: 1000, Hasta: '2026-01-15' }] });
    expect((await servicio.listar(1))[1]).toMatchObject({ Cambios: [] });
  });
  it('deshacer solo el ultimo, y queda como estaba', async () => {
    const { tarjetas, cambios, servicio } = armar();
    const antes = { ...tarjetas[0] };
    await servicio.cambiar(1, 1, nueva);
    await servicio.cambiar(1, 1, { ...nueva, Alias: 'BLACK', Ultimos4: '8888', Fecha: '2026-03-01' });
    await expect(servicio.deshacerCambio(1, 1, 1)).rejects.toThrow('ya no existe');
    await expect(servicio.deshacerCambio(2, 1, 2)).rejects.toThrow('ya no existe');
    await servicio.deshacerCambio(1, 1, 2);
    await servicio.deshacerCambio(1, 1, 1);
    expect(tarjetas[0]).toEqual(antes);
    expect(cambios).toEqual([]);
  });
  it('rechaza la de otra persona, una que ya tiene y fechas imposibles', async () => {
    const { cambios, servicio } = armar();
    await expect(servicio.cambiar(1, 3, nueva)).rejects.toThrow('no encontrada');
    await expect(servicio.cambiar(1, 1, { ...nueva, Ultimos4: '2222' })).rejects.toThrow('ya está en su Wallet');
    await expect(servicio.cambiar(1, 1, { ...nueva, Fecha: '2999-01-01' })).rejects.toThrow('futuro');
    await servicio.cambiar(1, 1, nueva);
    await expect(servicio.cambiar(1, 1, { ...nueva, Fecha: '2025-12-01' })).rejects.toThrow('anterior');
    expect(cambios).toHaveLength(1);
  });
  it('sin el script todo lo demas funciona y dice cual falta', async () => {
    const { tarjetas, servicio } = armar(true);
    expect(await servicio.listar(1)).toHaveLength(2);
    await expect(servicio.cambiar(1, 1, nueva)).rejects.toThrow(NO_DISPONIBLE);
    expect(tarjetas[0].Ultimos4).toBe('1111');
  });
});
