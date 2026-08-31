import {
  Column,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { Usuario } from '../../usuarios/entities/usuario.entity';
import { decimalTransformer } from '../../common/transformers/decimal.transformer';
import type { Periodicidad } from '../domain/financial-engine';

/* ============================================================================
   ENTIDAD: FuentesIngreso (tabla dbo.FuentesIngreso de la migración 002)
   ----------------------------------------------------------------------------
   Fuente de ingreso con periodicidad. Monto = 0 implica variable/irregular.
============================================================================ */

@Entity('FuentesIngreso')
export class FuenteIngreso {
  @PrimaryGeneratedColumn()
  Id: number;

  @Column({ type: 'int' })
  UsuarioId: number;

  @Column({ type: 'nvarchar', length: 100 })
  Nombre: string;

  @Column({ type: 'decimal', precision: 18, scale: 2, default: 0, transformer: decimalTransformer })
  Monto: number;

  @Column({ type: 'nvarchar', length: 20 })
  Periodicidad: Periodicidad;

  @Column({ type: 'bit', default: true })
  EsFijo: boolean;

  @Column({ type: 'nvarchar', length: 50, nullable: true })
  TipoIngreso: string | null;

  @Column({ type: 'date' })
  FechaInicio: string;

  @Column({ type: 'date', nullable: true })
  FechaFin: string | null;

  @Column({ type: 'tinyint', nullable: true })
  DiaMes: number | null;

  @Column({ type: 'nvarchar', length: 255, nullable: true })
  Notas: string | null;

  @Column({ type: 'bit', default: true })
  Activo: boolean;

  @ManyToOne(() => Usuario, { onDelete: 'NO ACTION' })
  @JoinColumn({ name: 'UsuarioId' })
  usuario: Usuario;
}