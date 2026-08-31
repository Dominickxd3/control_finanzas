import {
  Column,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { Usuario } from '../../usuarios/entities/usuario.entity';
import { decimalTransformer } from '../../common/transformers/decimal.transformer';
import type { AhorroObjetivo } from '../domain/financial-engine';

/* ============================================================================
   ENTIDAD: ConfiguracionAhorro (tabla dbo.ConfiguracionAhorro, migración 002)
   ----------------------------------------------------------------------------
   Ahorro objetivo del usuario: monto + periodicidad.
============================================================================ */

@Entity('ConfiguracionAhorro')
export class ConfiguracionAhorro {
  @PrimaryGeneratedColumn()
  Id: number;

  @Column({ type: 'int' })
  UsuarioId: number;

  @Column({ type: 'decimal', precision: 18, scale: 2, transformer: decimalTransformer })
  Monto: number;

  @Column({ type: 'nvarchar', length: 20 })
  Periodicidad: AhorroObjetivo['periodicidad'];

  @Column({ type: 'bit', default: true })
  Activo: boolean;

  @ManyToOne(() => Usuario, { onDelete: 'NO ACTION' })
  @JoinColumn({ name: 'UsuarioId' })
  usuario: Usuario;
}