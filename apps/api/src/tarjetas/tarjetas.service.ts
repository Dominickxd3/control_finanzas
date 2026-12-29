import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import type { TarjetaInput } from '@cf/shared';
import { Tarjeta } from './entities/tarjeta.entity';

/** Todas las consultas filtran por UsuarioId (aislamiento por usuario). */
@Injectable()
export class TarjetasService {
  constructor(
    @InjectRepository(Tarjeta)
    private readonly repository: Repository<Tarjeta>,
  ) {}

  listar(usuarioId: number): Promise<Tarjeta[]> {
    return this.repository.find({ where: { UsuarioId: usuarioId }, order: { Id: 'ASC' } });
  }

  /** Lo que no se envia queda vacio; en debito no hay linea ni fechas. */
  private datos(dto: TarjetaInput) {
    const credito = dto.Tipo === 'C';
    return {
      ...dto,
      Marca: dto.Marca ?? null,
      LineaCredito: credito ? (dto.LineaCredito ?? null) : null,
      DiaCorte: credito ? (dto.DiaCorte ?? null) : null,
      DiaPago: credito ? (dto.DiaPago ?? null) : null,
    };
  }

  crear(usuarioId: number, dto: TarjetaInput): Promise<Tarjeta> {
    return this.repository.save(this.repository.create({ ...this.datos(dto), UsuarioId: usuarioId }));
  }

  /** Reemplaza todos los datos de la tarjeta. */
  async actualizar(usuarioId: number, id: number, dto: TarjetaInput): Promise<{ mensaje: string }> {
    const result = await this.repository.update({ Id: id, UsuarioId: usuarioId }, this.datos(dto));
    if (!result.affected) throw new NotFoundException('Tarjeta no encontrada');
    return { mensaje: 'Tarjeta actualizada' };
  }

  async eliminar(usuarioId: number, id: number): Promise<{ mensaje: string }> {
    const result = await this.repository.delete({ Id: id, UsuarioId: usuarioId });
    if (!result.affected) throw new NotFoundException('Tarjeta no encontrada');
    return { mensaje: 'Tarjeta eliminada' };
  }
}
