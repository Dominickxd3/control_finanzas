import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import type { MetaInput, MetaParcialInput } from '@cf/shared';
import { MetaAhorro } from './entities/meta-ahorro.entity';

/* ============================================================================
   METAS AHORRO SERVICE
   ----------------------------------------------------------------------------
   Aislamiento por usuario, igual que transacciones.
   El progreso (%) se calcula en la API para el frontend.
============================================================================ */

@Injectable()
export class MetasAhorroService {
  constructor(
    @InjectRepository(MetaAhorro)
    private readonly metasRepository: Repository<MetaAhorro>,
  ) {}

  /** Lista las metas del usuario con su porcentaje de progreso. */
  async listar(usuarioId: number): Promise<(MetaAhorro & { Progreso: number })[]> {
    const metas = await this.metasRepository.find({
      where: { UsuarioId: usuarioId },
      order: { FechaLimite: 'ASC' },
    });

    return metas.map((meta) => ({
      ...meta,
      Progreso: Math.min(100, Math.round((meta.MontoActual / meta.MontoObjetivo) * 1000) / 10),
    }));
  }

  private async obtenerDelUsuario(usuarioId: number, id: number): Promise<MetaAhorro> {
    const meta = await this.metasRepository.findOne({
      where: { Id: id, UsuarioId: usuarioId },
    });
    if (!meta) {
      throw new NotFoundException('Meta de ahorro no encontrada');
    }
    return meta;
  }

  async obtener(usuarioId: number, id: number) {
    const meta = await this.obtenerDelUsuario(usuarioId, id);
    return {
      ...meta,
      Progreso: Math.min(100, Math.round((meta.MontoActual / meta.MontoObjetivo) * 1000) / 10),
    };
  }

  crear(usuarioId: number, dto: MetaInput): Promise<MetaAhorro> {
    const meta = this.metasRepository.create({
      ...dto,
      UsuarioId: usuarioId,
      MontoActual: dto.MontoActual ?? 0,
      FechaLimite: dto.FechaLimite ?? null,
    });
    return this.metasRepository.save(meta);
  }

  async actualizar(usuarioId: number, id: number, dto: MetaParcialInput) {
    await this.obtenerDelUsuario(usuarioId, id);
    await this.metasRepository.update(
      { Id: id, UsuarioId: usuarioId },
      {
        ...dto,
        ...(dto.FechaLimite !== undefined
          ? { FechaLimite: dto.FechaLimite || null } // "" o null -> limpia la fecha
          : {}),
      },
    );
    return this.obtener(usuarioId, id);
  }

  /** Suma en la propia base de datos: dos abonos simultaneos no se pisan. */
  async abonar(usuarioId: number, id: number, monto: number) {
    const { affected } = await this.metasRepository.increment({ Id: id, UsuarioId: usuarioId }, 'MontoActual', monto);
    if (!affected) throw new NotFoundException('Meta de ahorro no encontrada');
    return this.obtener(usuarioId, id);
  }

  async eliminar(usuarioId: number, id: number): Promise<{ mensaje: string }> {
    const meta = await this.obtenerDelUsuario(usuarioId, id);
    await this.metasRepository.remove(meta);
    return { mensaje: 'Meta de ahorro eliminada' };
  }
}