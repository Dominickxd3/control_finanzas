import {
  Column,
  CreateDateColumn,
  Entity,
  OneToMany,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { Transaccion } from '../../transacciones/entities/transaccion.entity';
import { decimalTransformer } from '../../common/transformers/decimal.transformer';
import { utcTransformer } from '../../common/transformers/utc.transformer';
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

  /** Fuera de las consultas y altas normales: el acceso funciona aunque falte ejecutar 005_ingreso_mensual.sql. */
  @Column({ type: 'decimal', precision: 12, scale: 2, nullable: true, select: false, insert: false, transformer: decimalTransformer })
  IngresoMensual: number | null;

  @Column({ type: 'decimal', precision: 12, scale: 2, nullable: true, select: false, insert: false, transformer: decimalTransformer })
  GastoMensual: number | null;

  /** Descuentos fijos en JSON e ingreso real de un solo mes (007_neto_y_tarjeta.sql). */
  @Column({ type: 'nvarchar', length: 2000, nullable: true, select: false, insert: false })
  Descuentos: string | null;

  @Column({ type: 'decimal', precision: 12, scale: 2, nullable: true, select: false, insert: false, transformer: decimalTransformer })
  IngresoMes: number | null;

  @Column({ type: 'char', length: 7, nullable: true, select: false, insert: false })
  MesIngreso: string | null;

  /** Recibir los avisos por correo (006_avisos_correo.sql). */
  @Column({ type: 'bit', select: false, insert: false })
  CorreoAvisos: boolean;

  /** Control de accesos (010_control_accesos.sql). La base pone P (pendiente) a cada cuenta nueva. */
  @Column({ type: 'char', length: 1, select: false, insert: false })
  Estado: 'P' | 'A' | 'R' | 'B';

  @Column({ type: 'char', length: 1, select: false, insert: false })
  Rol: 'A' | 'U';

  /** Modulos que se le quitaron, separados por comas */
  @Column({ type: 'nvarchar', length: 200, nullable: true, select: false, insert: false })
  Bloqueados: string | null;

  /** Hasta cuando permite que un administrador vea su cuenta (024_soporte.sql) */
  @Column({ type: 'datetime2', nullable: true, select: false, insert: false, transformer: utcTransformer })
  SoporteHasta: Date | null;

  /** No es columna: la sesion (Accesos.Id) del token con el que llego la peticion */
  Sesion?: number;

  /** No es columna: un administrador esta mirando esta cuenta (Soportes.Id). Solo lectura */
  Soporte?: number;

  @CreateDateColumn({ type: 'datetime2' })
  FechaCreacion: Date;

  // Relaciones (no se cargan por defecto, solo on-demand)
  @OneToMany(() => Transaccion, (t) => t.usuario)
  transacciones: Transaccion[];

  @OneToMany(() => MetaAhorro, (m) => m.usuario)
  metasAhorro: MetaAhorro[];
}