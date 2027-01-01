import 'reflect-metadata';
import type { Repository } from 'typeorm';
import { describe, expect, it, vi } from 'vitest';
import { NO_DISPONIBLE } from '../src/common/columna';
import type { Tarjeta } from '../src/tarjetas/entities/tarjeta.entity';
import { TarjetasService } from '../src/tarjetas/tarjetas.service';

const yape = { Banco: 'Yape', Alias: 'YAPE', Tipo: 'B' as const, Moneda: 'PEN' as const };
const errorSql = (number: number) => Object.assign(new Error('sql'), { number, driverError: { number } });

function armar(existe = true) {
  const m = { save: vi.fn(async (_e: unknown, x: object) => ({ ...x, Id: 9 })), update: vi.fn(async (..._a: unknown[]) => ({ affected: 1 })) };
  const repo = {
    find: vi.fn(async (_o: object): Promise<object[]> => []),
    create: vi.fn((x: object) => x),
    save: vi.fn(async (x: object) => x),
    existsBy: vi.fn(async (d: { Tipo?: string }) => existe && d.Tipo !== 'B'),
    update: vi.fn(async (..._a: unknown[]) => ({ affected: 1 })),
    increment: vi.fn(async (..._a: unknown[]) => ({ affected: 1 })),
    delete: vi.fn(async (_d: object) => ({ affected: 1 })),
    manager: { transaction: vi.fn(async (f: (x: typeof m) => unknown) => f(m)) },
  };
  return { repo, m, servicio: new TarjetasService(repo as unknown as Repository<Tarjeta>, { find: async () => [] } as unknown as ConstructorParameters<typeof TarjetasService>[1], { find: async () => [] } as unknown as ConstructorParameters<typeof TarjetasService>[2]) };
}

describe('billeteras', () => {
  it('sin billeteras no lee las columnas de 011', async () => {
    const { repo, servicio } = armar();
    repo.find.mockResolvedValueOnce([{ Id: 1, Tipo: 'C' }]);
    expect(await servicio.listar(1)).toEqual([{ Id: 1, Tipo: 'C', NumerosAnteriores: [], Cuentas: [], Cambios: [], Cierres: [] }]);
    expect(JSON.stringify(repo.find.mock.calls)).not.toMatch(/Fondos|VinculadaId/);
    repo.find.mockResolvedValueOnce([{ Id: 1, Tipo: 'C' }, { Id: 2, Tipo: 'B' }]).mockResolvedValueOnce([{ Id: 2, Fondos: 50, VinculadaId: null }]);
    expect((await servicio.listar(1))[1]).toMatchObject({ Id: 2, Fondos: 50 });
  });

  it('crea la billetera con su origen, y solo vincula tarjetas del usuario', async () => {
    const { m, repo, servicio } = armar();
    expect(await servicio.crear(1, { ...yape, VinculadaId: 4 })).toMatchObject({ Id: 9, UsuarioId: 1, Ultimos4: null, VinculadaId: 4 });
    expect(m.update.mock.lastCall!.slice(1)).toEqual([{ Id: 9, UsuarioId: 1 }, { VinculadaId: 4, Fondos: null }]);
    expect(repo.existsBy).toHaveBeenCalledWith({ Id: 4, UsuarioId: 1, Tipo: 'D' }); // nunca a una de credito
    repo.existsBy.mockResolvedValue(true); // ya la usa otra billetera
    await expect(servicio.crear(1, { ...yape, VinculadaId: 4 })).rejects.toMatchObject({ status: 409 });
    const ajena = armar(false);
    await expect(ajena.servicio.crear(1, { ...yape, VinculadaId: 4 })).rejects.toMatchObject({ status: 404 });
    expect(ajena.repo.manager.transaction).not.toHaveBeenCalled();
  });

  it('sin 011 explica que script falta', async () => {
    for (const n of [207, 547]) {
      const { repo, servicio } = armar();
      repo.manager.transaction.mockRejectedValueOnce(errorSql(n));
      await expect(servicio.crear(1, yape)).rejects.toMatchObject({ status: 503, message: NO_DISPONIBLE });
    }
  });

  it('recarga solo si tiene saldo anotado', async () => {
    const { repo, servicio } = armar();
    await servicio.recargar(1, 2, 30);
    expect(repo.increment.mock.lastCall).toMatchObject([{ Id: 2, UsuarioId: 1, Tipo: 'B' }, 'Fondos', 30]);
    repo.increment.mockResolvedValueOnce({ affected: 0 });
    await expect(servicio.recargar(1, 2, 30)).rejects.toMatchObject({ status: 409 });
  });

  it('recuerda los numeros anteriores, y sin 012 la lista funciona igual', async () => {
    const { repo, servicio } = armar();
    repo.find.mockResolvedValueOnce([{ Id: 1, Tipo: 'C' }]).mockResolvedValueOnce([{ Id: 1, NumerosAnteriores: ['1111'] }]);
    expect(await servicio.listar(1)).toEqual([{ Id: 1, Tipo: 'C', NumerosAnteriores: ['1111'], Cuentas: [], Cambios: [], Cierres: [] }]);
    repo.find.mockResolvedValueOnce([{ Id: 1, Tipo: 'C' }]).mockRejectedValueOnce(errorSql(207));
    expect(await servicio.listar(1)).toEqual([{ Id: 1, Tipo: 'C', NumerosAnteriores: [], Cuentas: [], Cambios: [], Cierres: [] }]);

    await servicio.numerosAnteriores(1, 4, ['1111', '2222']);
    expect(repo.update.mock.lastCall).toMatchObject([{ Id: 4, UsuarioId: 1 }, { NumerosAnteriores: ['1111', '2222'] }]);
    repo.update.mockResolvedValueOnce({ affected: 0 });
    await expect(servicio.numerosAnteriores(2, 4, ['1111'])).rejects.toMatchObject({ status: 404 });
    repo.update.mockRejectedValueOnce(errorSql(207));
    await expect(servicio.numerosAnteriores(1, 4, ['1111'])).rejects.toMatchObject({ status: 503, message: NO_DISPONIBLE });
  });

  it('guarda la cuenta de ahorros, y sin 015 la lista funciona igual', async () => {
    const { repo, servicio } = armar();
    repo.find.mockResolvedValueOnce([{ Id: 1, Tipo: 'D' }]).mockResolvedValueOnce([]).mockResolvedValueOnce([{ Id: 1, Cuentas: ['011'] }]);
    expect(await servicio.listar(1)).toMatchObject([{ Id: 1, Cuentas: ['011'] }]);
    repo.find.mockResolvedValueOnce([{ Id: 1, Tipo: 'D' }]).mockResolvedValueOnce([{ Id: 1, NumerosAnteriores: ['1111'] }]).mockRejectedValueOnce(errorSql(207));
    expect(await servicio.listar(1)).toMatchObject([{ NumerosAnteriores: ['1111'], Cuentas: [] }]);
    await servicio.cuentas(1, 4, ['011']);
    expect(repo.update.mock.lastCall).toMatchObject([{ Id: 4, UsuarioId: 1 }, { Cuentas: ['011'] }]);
    repo.update.mockResolvedValueOnce({ affected: 0 });
    await expect(servicio.cuentas(2, 4, ['011'])).rejects.toMatchObject({ status: 404 });
    repo.update.mockRejectedValueOnce(errorSql(207));
    await expect(servicio.cuentas(1, 4, ['011'])).rejects.toMatchObject({ status: 503, message: NO_DISPONIBLE });
  });

  it('al eliminar una tarjeta suelta sus billeteras, y funciona sin 011', async () => {
    const { repo, servicio } = armar();
    await servicio.eliminar(1, 4);
    expect(repo.update).toHaveBeenCalledWith({ UsuarioId: 1, VinculadaId: 4 }, { VinculadaId: null });
    repo.update.mockRejectedValueOnce(errorSql(207));
    await servicio.eliminar(1, 4);
    expect(repo.delete).toHaveBeenCalledTimes(2);
  });
});
