import {
  Column,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { Usuario } from '../../usuarios/entities/usuario.entity';
import { Categoria } from '../../categorias/entities/categoria.entity';
import { decimalTransformer } from '../../common/transformers/decimal.transformer';
import type { Periodicidad } from '../domain/financial-engine';

/* ============================================================================
   ENTIDAD: GastosRecurrentes (tabla dbo.GastosRecurrentes, migración 002)
   ----------------------------------------------------------------------------
   Obligación futura con periodicidad. NO es una transacción real.
============================================================================ */

@Entity('GastosRecurrentes')
export class GastoRecurrente {
  @PrimaryGeneratedColumn()
  Id: number;

  @Column({ type: 'int' })
  UsuarioId: number;

  @Column({ type: 'int', nullable: true })
  CategoriaId: number | null;

  @Column({ type: 'nvarchar', length: 100 })
  Nombre: string;

  @Column({ type: 'decimal', precision: 18, scale: 2, transformer: decimalTransformer })
  Monto: number;

  @Column({ type: 'nvarchar', length: 20 })
  Periodicidad: Periodicidad;

  @Column({ type: 'date' })
  FechaInicio: string;

  @Column({ type: 'date', nullable: true })
  FechaFin: string | null;

  @Column({ type: 'tinyint', nullable: true })
  DiaMes: number | null;

  @Column({ type: 'bit', default: true })
  Activo: boolean;

  @ManyToOne(() => Usuario, { onDelete: 'NO ACTION' })
  @JoinColumn({ name: 'UsuarioId' })
  usuario: Usuario;

  @ManyToOne(() => Categoria, { onDelete: 'NO ACTION' })
  @JoinColumn({ name: 'CategoriaId' })
  categoria: Categoria | null;
}