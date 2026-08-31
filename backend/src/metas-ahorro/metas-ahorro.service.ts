import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { MetaAhorro } from './entities/meta-ahorro.entity';
import { AporteMeta } from '../finanzas/entities/aporte-meta.entity';
import { CrearMetaAhorroDto } from './dto/crear-meta-ahorro.dto';
import { ActualizarMetaAhorroDto } from './dto/actualizar-meta-ahorro.dto';

/* ============================================================================
   METAS AHORRO SERVICE
   ----------------------------------------------------------------------------
   Aislamiento por usuario, igual que transacciones.
   El progreso (%) se calcula en la API para el frontend.
   Cada aporte (incremento de MontoActual) se registra en AportesMeta para
   mantener el histórico y poder proyectar la fecha de cumplimiento con la
   tasa real de ahorro.
============================================================================ */

@Injectable()
export class MetasAhorroService {
  constructor(
    @InjectRepository(MetaAhorro)
    private readonly metasRepository: Repository<MetaAhorro>,
    @InjectRepository(AporteMeta)
    private readonly aportesRepository: Repository<AporteMeta>,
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

  async crear(usuarioId: number, dto: CrearMetaAhorroDto): Promise<MetaAhorro> {
    const meta = this.metasRepository.create({
      ...dto,
      UsuarioId: usuarioId,
      MontoActual: dto.MontoActual ?? 0,
      FechaLimite: dto.FechaLimite ?? null,
    });
    const guardada = await this.metasRepository.save(meta);

    // Registra el aporte inicial (histórico) si arranca con saldo.
    if (dto.MontoActual && dto.MontoActual > 0) {
      await this.registrarAporte(meta.Id, usuarioId, dto.MontoActual, 'Aporte inicial');
    }
    return guardada;
  }

  async actualizar(usuarioId: number, id: number, dto: ActualizarMetaAhorroDto) {
    const actual = await this.obtenerDelUsuario(usuarioId, id);
    await this.metasRepository.update(
      { Id: id, UsuarioId: usuarioId },
      {
        ...dto,
        ...(dto.FechaLimite !== undefined
          ? { FechaLimite: dto.FechaLimite || null } // "" o null -> limpia la fecha
          : {}),
      },
    );

    // Si el nuevo MontoActual es mayor, registra el delta como aporte.
    if (dto.MontoActual !== undefined && dto.MontoActual > actual.MontoActual) {
      const delta = Math.round((dto.MontoActual - actual.MontoActual) * 100) / 100;
      await this.registrarAporte(id, usuarioId, delta, 'Abono');
    }

    return this.obtener(usuarioId, id);
  }

  async eliminar(usuarioId: number, id: number): Promise<{ mensaje: string }> {
    const meta = await this.obtenerDelUsuario(usuarioId, id);
    await this.metasRepository.remove(meta);
    return { mensaje: 'Meta de ahorro eliminada' };
  }

  /** Histórico de aportes de una meta del usuario. */
  listarAportes(usuarioId: number, id: number): Promise<AporteMeta[]> {
    return this.aportesRepository.find({
      where: { MetaId: id, UsuarioId: usuarioId },
      order: { Fecha: 'DESC' },
    });
  }

  private async registrarAporte(
    metaId: number,
    usuarioId: number,
    monto: number,
    notas: string,
  ): Promise<void> {
    if (monto <= 0) return;
    const aporte = this.aportesRepository.create({
      MetaId: metaId,
      UsuarioId: usuarioId,
      Monto: monto,
      Notas: notas,
    });
    await this.aportesRepository.save(aporte);
  }
}