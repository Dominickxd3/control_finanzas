import {
  Column,
  CreateDateColumn,
  Entity,
  OneToMany,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { Transaccion } from '../../transacciones/entities/transaccion.entity';
import { MetaAhorro } from '../../metas-ahorro/entities/meta-ahorro.entity';

/* ============================================================================
   ENTIDAD: Usuarios (tabla dbo.Usuarios del schema.sql)
============================================================================ */

@Entity('Usuarios')
export class Usuario {
  @PrimaryGeneratedColumn()
  Id: number;

  @Column({ type: 'nvarchar', length: 100 })
  Nombre: string;

  @Column({ type: 'nvarchar', length: 255 })
  Email: string;

  /** Hash de la contrasena (bcryptjs). Nunca exponer este campo en la API. */
  @Column({ type: 'nvarchar', length: 255, select: false })
  PasswordHash: string;

  @CreateDateColumn({ type: 'datetime2' })
  FechaCreacion: Date;

  // Relaciones (no se cargan por defecto, solo on-demand)
  @OneToMany(() => Transaccion, (t) => t.usuario)
  transacciones: Transaccion[];

  @OneToMany(() => MetaAhorro, (m) => m.usuario)
  metasAhorro: MetaAhorro[];
}