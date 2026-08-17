import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Transaccion } from './entities/transaccion.entity';
import { CrearTransaccionDto } from './dto/crear-transaccion.dto';
import { ActualizarTransaccionDto } from './dto/actualizar-transaccion.dto';
import { ListarTransaccionesDto } from './dto/listar-transacciones.dto';

/* ============================================================================
   TRANSACCIONES SERVICE
   ----------------------------------------------------------------------------
   TODAS las consultas filtran por UsuarioId: un usuario jamas puede ver o
   tocar transacciones de otro (aislamiento por usuario).
============================================================================ */

@Injectable()
export class TransaccionesService {
  constructor(
    @InjectRepository(Transaccion)
    private readonly transaccionesRepository: Repository<Transaccion>,
  ) {}

  /** Listado con filtros opcionales y la categoria incluida. */
  listar(usuarioId: number, filtros: ListarTransaccionesDto): Promise<Transaccion[]> {
    const qb = this.transaccionesRepository
      .createQueryBuilder('t')
      .innerJoinAndSelect('t.categoria', 'c')
      .where('t.UsuarioId = :usuarioId', { usuarioId });

    if (filtros.tipo) qb.andWhere('c.Tipo = :tipo', { tipo: filtros.tipo });
    if (filtros.categoriaId) qb.andWhere('t.CategoriaId = :categoriaId', { categoriaId: filtros.categoriaId });
    if (filtros.desde) qb.andWhere('t.Fecha >= :desde', { desde: filtros.desde });
    if (filtros.hasta) qb.andWhere('t.Fecha <= :hasta', { hasta: filtros.hasta });

    return qb.orderBy('t.Fecha', 'DESC').getMany();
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

  crear(usuarioId: number, dto: CrearTransaccionDto): Promise<Transaccion> {
    const transaccion = this.transaccionesRepository.create({
      ...dto,
      UsuarioId: usuarioId,
      Fecha: new Date(dto.Fecha),
    });
    return this.transaccionesRepository.save(transaccion);
  }

  async actualizar(usuarioId: number, id: number, dto: ActualizarTransaccionDto) {
    await this.obtenerDelUsuario(usuarioId, id);
    await this.transaccionesRepository.update(
      { Id: id, UsuarioId: usuarioId },
      {
        ...dto,
        ...(dto.Fecha ? { Fecha: new Date(dto.Fecha) } : {}),
      },
    );
    return this.obtenerDelUsuario(usuarioId, id);
  }

  async eliminar(usuarioId: number, id: number): Promise<{ mensaje: string }> {
    const transaccion = await this.obtenerDelUsuario(usuarioId, id);
    await this.transaccionesRepository.remove(transaccion);
    return { mensaje: 'Transaccion eliminada' };
  }
}