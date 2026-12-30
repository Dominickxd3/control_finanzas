import { ConflictException, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, IsNull, Not, Repository } from 'typeorm';
import type { TarjetaInput } from '@cf/shared';
import { exigirScript, faltaColumna, tieneDependientes } from '../common/columna';
import { Tarjeta } from './entities/tarjeta.entity';

/** Tarjetas y billeteras del usuario. Las columnas de 011 solo se leen si ya tiene alguna billetera. */
export async function listarTarjetas(repository: Repository<Tarjeta>, UsuarioId: number): Promise<Tarjeta[]> {
  const tarjetas = await repository.find({ where: { UsuarioId }, order: { Id: 'ASC' } });
  if (!tarjetas.some((t) => t.Tipo === 'B')) return tarjetas;
  const extras = await repository.find({ where: { UsuarioId, Tipo: 'B' }, select: { Id: true, VinculadaId: true, Fondos: true } });
  const de = new Map(extras.map((e) => [e.Id, e]));
  return tarjetas.map((t) => Object.assign(t, { VinculadaId: de.get(t.Id)?.VinculadaId ?? null, Fondos: de.get(t.Id)?.Fondos ?? null }));
}

/** Sin 011 la base rechaza el tipo B (regla) o no encuentra las columnas. */
function exigir011(e: unknown): never {
  if (faltaColumna(e) || tieneDependientes(e)) throw new ServiceUnavailableException('Falta ejecutar database/011_billeteras.sql en la base de datos');
  throw e;
}

/** Todas las consultas filtran por UsuarioId (aislamiento por usuario). */
@Injectable()
export class TarjetasService {
  constructor(
    @InjectRepository(Tarjeta)
    private readonly repository: Repository<Tarjeta>,
  ) {}

  async listar(usuarioId: number): Promise<Tarjeta[]> {
    const tarjetas = await listarTarjetas(this.repository, usuarioId);
    if (!tarjetas.length) return tarjetas;
    const [numeros, cuentas] = [await this.lista(usuarioId, 'NumerosAnteriores'), await this.lista(usuarioId, 'Cuentas')];
    return tarjetas.map((t) => Object.assign(t, { NumerosAnteriores: numeros.get(t.Id) ?? [], Cuentas: cuentas.get(t.Id) ?? [] }));
  }

  /** Una columna que puede faltar (012 o 015): sin ella todo lo demas funciona igual. */
  private async lista(UsuarioId: number, columna: 'NumerosAnteriores' | 'Cuentas') {
    const filas = await this.repository.find({ where: { UsuarioId }, select: { Id: true, [columna]: true } }).catch((e): Tarjeta[] => {
      if (faltaColumna(e)) return [];
      throw e;
    });
    return new Map(filas.map((f) => [f.Id, f[columna]]));
  }

  async cuentas(usuarioId: number, id: number, Cuentas: string[]): Promise<{ mensaje: string }> {
    const result = await this.repository
      .update({ Id: id, UsuarioId: usuarioId, Tipo: In(['C', 'D']) }, { Cuentas })
      .catch((e) => exigirScript(e, '015_cuenta_ahorros.sql'));
    if (!result.affected) throw new NotFoundException('Tarjeta no encontrada');
    return { mensaje: 'Cuenta guardada' };
  }

  async numerosAnteriores(usuarioId: number, id: number, NumerosAnteriores: string[]): Promise<{ mensaje: string }> {
    const result = await this.repository
      .update({ Id: id, UsuarioId: usuarioId, Tipo: In(['C', 'D']) }, { NumerosAnteriores })
      .catch((e) => exigirScript(e, '012_numeros_anteriores.sql'));
    if (!result.affected) throw new NotFoundException('Tarjeta no encontrada');
    return { mensaje: 'Números anteriores guardados' };
  }

  /** Lo que no se envia queda vacio; solo el credito tiene linea y fechas, y una billetera no tiene numero ni marca. */
  private datos({ VinculadaId: _v, Fondos: _f, ...dto }: TarjetaInput) {
    const credito = dto.Tipo === 'C';
    const billetera = dto.Tipo === 'B';
    return {
      ...dto,
      Ultimos4: billetera ? null : dto.Ultimos4,
      Marca: billetera ? null : (dto.Marca ?? null),
      LineaCredito: credito ? (dto.LineaCredito ?? null) : null,
      DiaCorte: credito ? (dto.DiaCorte ?? null) : null,
      DiaPago: credito ? (dto.DiaPago ?? null) : null,
    };
  }

  /** De donde sale el dinero de la billetera. La tarjeta vinculada debe ser suya y no otra billetera. */
  private async origen(usuarioId: number, { VinculadaId, Fondos }: TarjetaInput) {
    if (VinculadaId && !(await this.repository.existsBy({ Id: VinculadaId, UsuarioId: usuarioId, Tipo: In(['C', 'D']) }))) {
      throw new NotFoundException('La tarjeta vinculada no existe');
    }
    return { VinculadaId: VinculadaId ?? null, Fondos: Fondos ?? null };
  }

  async crear(usuarioId: number, dto: TarjetaInput): Promise<Tarjeta> {
    const nueva = this.repository.create({ ...this.datos(dto), UsuarioId: usuarioId });
    if (dto.Tipo !== 'B') return this.repository.save(nueva);
    const origen = await this.origen(usuarioId, dto);
    return this.repository.manager
      .transaction(async (m) => {
        const guardada = await m.save(Tarjeta, nueva);
        await m.update(Tarjeta, { Id: guardada.Id, UsuarioId: usuarioId }, origen);
        return Object.assign(guardada, origen);
      })
      .catch(exigir011);
  }

  /** Reemplaza todos los datos de la tarjeta. */
  async actualizar(usuarioId: number, id: number, dto: TarjetaInput): Promise<{ mensaje: string }> {
    const result = dto.Tipo === 'B'
      ? await this.repository.update({ Id: id, UsuarioId: usuarioId, Tipo: 'B' }, { ...this.datos(dto), ...(await this.origen(usuarioId, dto)) }).catch(exigir011)
      : await this.repository.update({ Id: id, UsuarioId: usuarioId }, this.datos(dto));
    if (!result.affected) throw new NotFoundException('Tarjeta no encontrada');
    return { mensaje: 'Tarjeta actualizada' };
  }

  /** Suma a una billetera con saldo anotado. Lo hace la base: dos recargas seguidas no se pisan. */
  async recargar(usuarioId: number, id: number, monto: number): Promise<{ mensaje: string }> {
    const result = await this.repository.increment({ Id: id, UsuarioId: usuarioId, Tipo: 'B', Fondos: Not(IsNull()) }, 'Fondos', monto).catch(exigir011);
    if (!result.affected) throw new ConflictException('Primero anote el saldo de esta billetera');
    return { mensaje: 'Saldo agregado' };
  }

  /** Las billeteras que dependian de la tarjeta se conservan, ya sin vinculo. */
  async eliminar(usuarioId: number, id: number): Promise<{ mensaje: string }> {
    await this.repository.update({ UsuarioId: usuarioId, VinculadaId: id }, { VinculadaId: null }).catch((e) => {
      if (!faltaColumna(e)) throw e; // sin 011 no hay billeteras
    });
    const result = await this.repository.delete({ Id: id, UsuarioId: usuarioId });
    if (!result.affected) throw new NotFoundException('Tarjeta no encontrada');
    return { mensaje: 'Tarjeta eliminada' };
  }
}
