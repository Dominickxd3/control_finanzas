import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';
import { decimalTransformer } from '../../common/transformers/decimal.transformer';

export type Resultado = 'INGRESO' | 'SOLICITUD' | 'CLAVE' | 'NEGADO';

/** Tabla dbo.Accesos (010_control_accesos.sql). Un INGRESO es tambien la sesion: su Id viaja en el token. */
@Entity('Accesos')
export class Acceso {
  @PrimaryGeneratedColumn()
  Id: number;

  @Column({ type: 'int' })
  UsuarioId: number;

  /** UTC; la pone la base */
  @Column({ type: 'datetime2', insert: false })
  Fecha: Date;

  @Column({ type: 'varchar', length: 10 })
  Resultado: Resultado;

  /** C contrasena, G Google */
  @Column({ type: 'char', length: 1 })
  Metodo: 'C' | 'G';

  @Column({ type: 'varchar', length: 45, nullable: true })
  Ip: string | null;

  @Column({ type: 'nvarchar', length: 300, nullable: true })
  Navegador: string | null;

  @Column({ type: 'decimal', precision: 9, scale: 6, nullable: true, transformer: decimalTransformer })
  Latitud: number | null;

  @Column({ type: 'decimal', precision: 9, scale: 6, nullable: true, transformer: decimalTransformer })
  Longitud: number | null;

  @Column({ type: 'int', nullable: true })
  PrecisionM: number | null;

  @Column({ type: 'varchar', length: 15, nullable: true })
  SinUbicacion: string | null;

  @Column({ type: 'datetime2', nullable: true })
  CerradaEn: Date | null;
}
