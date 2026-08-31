import {
  Column,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { Usuario } from '../../usuarios/entities/usuario.entity';
import { MetaAhorro } from '../../metas-ahorro/entities/meta-ahorro.entity';
import { decimalTransformer } from '../../common/transformers/decimal.transformer';

/* ============================================================================
   ENTIDAD: AportesMeta (tabla dbo.AportesMeta, migración 002)
   ----------------------------------------------------------------------------
   Histórico de aportes a una meta de ahorro (facilita proyección por tasa real).
============================================================================ */

@Entity('AportesMeta')
export class AporteMeta {
  @PrimaryGeneratedColumn()
  Id: number;

  @Column({ type: 'int' })
  MetaId: number;

  @Column({ type: 'int' })
  UsuarioId: number;

  @Column({ type: 'decimal', precision: 18, scale: 2, transformer: decimalTransformer })
  Monto: number;

  @Column({ type: 'datetime2' })
  Fecha: Date;

  @Column({ type: 'nvarchar', length: 255, nullable: true })
  Notas: string | null;

  @ManyToOne(() => MetaAhorro, { onDelete: 'NO ACTION' })
  @JoinColumn({ name: 'MetaId' })
  meta: MetaAhorro;

  @ManyToOne(() => Usuario, { onDelete: 'NO ACTION' })
  @JoinColumn({ name: 'UsuarioId' })
  usuario: Usuario;
}