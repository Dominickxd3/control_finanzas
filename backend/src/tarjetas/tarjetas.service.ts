import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Tarjeta } from './entities/tarjeta.entity';
import { CrearTarjetaDto } from './dto/crear-tarjeta.dto';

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

  crear(usuarioId: number, dto: CrearTarjetaDto): Promise<Tarjeta> {
    const credito = dto.Tipo === 'C';
    return this.repository.save(
      this.repository.create({
        ...dto,
        LineaCredito: credito ? (dto.LineaCredito ?? null) : null,
        DiaCorte: credito ? (dto.DiaCorte ?? null) : null,
        DiaPago: credito ? (dto.DiaPago ?? null) : null,
        UsuarioId: usuarioId,
      }),
    );
  }

  async eliminar(usuarioId: number, id: number): Promise<{ mensaje: string }> {
    const result = await this.repository.delete({ Id: id, UsuarioId: usuarioId });
    if (!result.affected) throw new NotFoundException('Tarjeta no encontrada');
    return { mensaje: 'Tarjeta eliminada' };
  }
}
