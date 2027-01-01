import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';
import { utcTransformer } from '../../common/transformers/utc.transformer';

/** Tabla dbo.Errores (023_errores_y_equipos.sql). Nunca lleva montos ni movimientos. */
@Entity('Errores')
export class RegistroError {
  @PrimaryGeneratedColumn()
  Id: number;

  @Column({ type: 'int' })
  UsuarioId: number;

  /** La pone la base */
  @Column({ type: 'datetime2', insert: false, transformer: utcTransformer })
  Fecha: Date;

  /** El de la API; null si fallo la pantalla */
  @Column({ type: 'smallint', nullable: true })
  Codigo: number | null;

  /** "POST /api/transacciones/:id" o, si fallo la pantalla, "/tarjetas" */
  @Column({ type: 'varchar', length: 120 })
  Lugar: string;

  @Column({ type: 'nvarchar', length: 300 })
  Mensaje: string;

  @Column({ type: 'nvarchar', length: 300, nullable: true })
  Navegador: string | null;
}
