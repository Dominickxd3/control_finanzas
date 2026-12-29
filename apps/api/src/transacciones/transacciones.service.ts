import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import type { FiltrosTransaccion, ImportarInput, TransaccionInput } from '@cf/shared';
import { exigirScript, faltaColumna } from '../common/columna';
import { Tarjeta } from '../tarjetas/entities/tarjeta.entity';
import { diaLocal } from '../common/fecha';
import { Transaccion } from './entities/transaccion.entity';

/* ============================================================================
   TRANSACCIONES SERVICE
   ----------------------------------------------------------------------------
   TODAS las consultas filtran por UsuarioId: un usuario jamas puede ver o
   tocar transacciones de otro (aislamiento por usuario).
============================================================================ */

const SCRIPT = '007_neto_y_tarjeta.sql';

@Injectable()
export class TransaccionesService {
  constructor(
    @InjectRepository(Transaccion)
    private readonly transaccionesRepository: Repository<Transaccion>,
    @InjectRepository(Tarjeta)
    private readonly tarjetasRepository: Repository<Tarjeta>,
  ) {}

  /** Listado con filtros opcionales y la categoria incluida. */
  async listar(usuarioId: number, filtros: FiltrosTransaccion): Promise<Transaccion[]> {
    const qb = this.transaccionesRepository
      .createQueryBuilder('t')
      .innerJoinAndSelect('t.categoria', 'c')
      .where('t.UsuarioId = :usuarioId', { usuarioId });

    if (filtros.tipo) qb.andWhere('c.Tipo = :tipo', { tipo: filtros.tipo });
    if (filtros.categoriaId) qb.andWhere('t.CategoriaId = :categoriaId', { categoriaId: filtros.categoriaId });
    if (filtros.desde) qb.andWhere('t.Fecha >= :desde', { desde: filtros.desde });
    if (filtros.hasta) qb.andWhere('t.Fecha <= :hasta', { hasta: filtros.hasta });

    qb.orderBy('t.Fecha', 'DESC');
    try {
      return await qb.clone().addSelect('t.TarjetaId').getMany();
    } catch (e) {
      if (!faltaColumna(e)) throw e;
      return qb.getMany(); // sin 007 se listan igual, sin la tarjeta
    }
  }

  /** La tarjeta debe ser del mismo usuario. */
  private async exigirTarjeta(usuarioId: number, id: number): Promise<void> {
    if (!(await this.tarjetasRepository.existsBy({ Id: id, UsuarioId: usuarioId }))) {
      throw new NotFoundException('Tarjeta no encontrada');
    }
  }

  /** Devuelve una transaccion SOLO si pertenece al usuario. */
  private async obtenerDelUsuario(usuarioId: number, id: number): Promise<Transaccion> {
    const transaccion = await this.transaccionesRepository.findOne({
      where: { Id: id, UsuarioId: usuarioId },
      relations: ['categoria'],
    });
    if (!transaccion) {
      throw new NotFoundException('Transaccion no encontrada');
    }
    return transaccion;
  }

  obtener(usuarioId: number, id: number): Promise<Transaccion> {
    return this.obtenerDelUsuario(usuarioId, id);
  }

  async crear(usuarioId: number, { TarjetaId, ...dto }: TransaccionInput): Promise<Transaccion> {
    if (TarjetaId) await this.exigirTarjeta(usuarioId, TarjetaId);
    const transaccion = this.transaccionesRepository.create({
      ...dto,
      UsuarioId: usuarioId,
      Fecha: diaLocal(dto.Fecha),
      Descripcion: dto.Descripcion || null,
    });
    if (!TarjetaId) return this.transaccionesRepository.save(transaccion);
    // Todo o nada: si la tarjeta no se puede anotar, el gasto tampoco se guarda
    return this.transaccionesRepository.manager
      .transaction(async (m) => {
        const guardada = await m.save(Transaccion, transaccion);
        await m.update(Transaccion, { Id: guardada.Id, UsuarioId: usuarioId }, { TarjetaId });
        return guardada;
      })
      .catch((e) => exigirScript(e, SCRIPT));
  }

  /** Guarda todos los gastos del estado de cuenta o ninguno. */
  async importar(usuarioId: number, { TarjetaId, Movimientos }: ImportarInput): Promise<{ guardados: number }> {
    await this.exigirTarjeta(usuarioId, TarjetaId);
    await this.transaccionesRepository.manager
      .transaction(async (m) => {
        const filas = Movimientos.map((d) =>
          this.transaccionesRepository.create({ ...d, UsuarioId: usuarioId, Fecha: diaLocal(d.Fecha), Descripcion: d.Descripcion || null }),
        );
        const guardadas = await m.save(Transaccion, filas);
        await m.update(Transaccion, { Id: In(guardadas.map((g) => g.Id)), UsuarioId: usuarioId }, { TarjetaId });
      })
      .catch((e) => exigirScript(e, SCRIPT));
    return { guardados: Movimientos.length };
  }

  async actualizar(usuarioId: number, id: number, dto: Partial<TransaccionInput>) {
    await this.obtenerDelUsuario(usuarioId, id);
    if (dto.TarjetaId) await this.exigirTarjeta(usuarioId, dto.TarjetaId);
    await this.transaccionesRepository.update(
      { Id: id, UsuarioId: usuarioId },
      {
        ...dto,
        ...(dto.Fecha ? { Fecha: diaLocal(dto.Fecha) } : {}),
        // "" borra la descripcion
        ...(dto.Descripcion !== undefined ? { Descripcion: dto.Descripcion || null } : {}),
      },
    ).catch((e) => exigirScript(e, SCRIPT));
    return this.obtenerDelUsuario(usuarioId, id);
  }

  async eliminar(usuarioId: number, id: number): Promise<{ mensaje: string }> {
    const transaccion = await this.obtenerDelUsuario(usuarioId, id);
    await this.transaccionesRepository.remove(transaccion);
    return { mensaje: 'Transaccion eliminada' };
  }
}