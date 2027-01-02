import type { CambioSoporte } from '@cf/shared';
import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';
import { utcTransformer } from '../../common/transformers/utc.transformer';

/** PERMITIO y RETIRO ya no se usan: quedan en registros antiguos. Los cambios necesitan 026 */
export type AccionSoporte = 'PERMITIO' | 'RETIRO' | 'ENTRO' | 'TELEGRAM' | 'AVISOS' | CambioSoporte;

/** Tabla dbo.Soportes (024_soporte.sql): todo lo que tiene que ver con la ayuda de un administrador. Un ENTRO es tambien su sesion. */
@Entity('Soportes')
export class Soporte {
  @PrimaryGeneratedColumn()
  Id: number;

  /** De quien es la cuenta */
  @Column({ type: 'int' })
  UsuarioId: number;

  /** Quien lo hizo: la propia persona o un administrador */
  @Column({ type: 'int' })
  PorId: number;

  @Column({ type: 'varchar', length: 10 })
  Accion: AccionSoporte;

  /** La pone la base */
  @Column({ type: 'datetime2', insert: false, transformer: utcTransformer })
  Fecha: Date;

  @Column({ type: 'datetime2', nullable: true, transformer: utcTransformer })
  Vence: Date | null;

  @Column({ type: 'datetime2', nullable: true, transformer: utcTransformer })
  CerradaEn: Date | null;

  @Column({ type: 'varchar', length: 45, nullable: true })
  Ip: string | null;

  @Column({ type: 'nvarchar', length: 300, nullable: true })
  Navegador: string | null;
}
