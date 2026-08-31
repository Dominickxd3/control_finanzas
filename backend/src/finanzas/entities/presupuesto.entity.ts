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

/* ============================================================================
   ENTIDAD: Presupuestos (tabla dbo.Presupuestos, migración 002)
   ----------------------------------------------------------------------------
   Presupuesto por período. CategoriaId NULL = presupuesto global del período.
============================================================================ */

export type PeriodicidadPresupuesto =
  | 'DIARIO'
  | 'SEMANAL'
  | 'QUINCENAL'
  | 'MENSUAL'
  | 'ANUAL';

@Entity('Presupuestos')
export class Presupuesto {
  @PrimaryGeneratedColumn()
  Id: number;

  @Column({ type: 'int' })
  UsuarioId: number;

  @Column({ type: 'int', nullable: true })
  CategoriaId: number | null;

  @Column({ type: 'nvarchar', length: 20 })
  Periodicidad: PeriodicidadPresupuesto;

  @Column({ type: 'decimal', precision: 18, scale: 2, transformer: decimalTransformer })
  Monto: number;

  @Column({ type: 'date' })
  FechaInicio: string;

  @Column({ type: 'bit', default: true })
  Activo: boolean;

  @ManyToOne(() => Usuario, { onDelete: 'NO ACTION' })
  @JoinColumn({ name: 'UsuarioId' })
  usuario: Usuario;

  @ManyToOne(() => Categoria, { onDelete: 'NO ACTION' })
  @JoinColumn({ name: 'CategoriaId' })
  categoria: Categoria | null;
}