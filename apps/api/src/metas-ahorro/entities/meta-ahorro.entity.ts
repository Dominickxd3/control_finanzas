import {
  Column,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  type Relation,
} from 'typeorm';
import { Usuario } from '../../usuarios/entities/usuario.entity';
import { decimalTransformer } from '../../common/transformers/decimal.transformer';

/* ============================================================================
   ENTIDAD: MetasAhorro (tabla dbo.MetasAhorro del schema.sql)
   ----------------------------------------------------------------------------
   MontoActual puede igualar o superar a MontoObjetivo (meta cumplida).
   FechaLimite es DATE (no DATETIME) y es opcional.
============================================================================ */

@Entity('MetasAhorro')
export class MetaAhorro {
  @PrimaryGeneratedColumn()
  Id: number;

  @Column({ type: 'int' })
  UsuarioId: number;

  @Column({ type: 'nvarchar', length: 100 })
  Nombre: string;

  @Column({ type: 'decimal', precision: 18, scale: 2, transformer: decimalTransformer })
  MontoObjetivo: number;

  @Column({ type: 'decimal', precision: 18, scale: 2, default: 0, transformer: decimalTransformer })
  MontoActual: number;

  @Column({ type: 'date', nullable: true })
  FechaLimite: string | null;

  @ManyToOne(() => Usuario, { onDelete: 'NO ACTION' })
  @JoinColumn({ name: 'UsuarioId' })
  usuario: Relation<Usuario>;
}