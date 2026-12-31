import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';
import { decimalTransformer } from '../../common/transformers/decimal.transformer';

/** Un aviso del banco ya leido (tabla de 016_movimientos_correo.sql). */
@Entity('MovimientosCorreo')
export class MovimientoCorreo {
  @PrimaryGeneratedColumn()
  Id: number;

  @Column({ type: 'int' })
  UsuarioId: number;

  /** SHA-256 del Message-ID; 'manual-...' si lo anoto la persona. En ese caso Detalle dice "cuenta>tarjeta" con sus Id */
  @Column({ type: 'char', length: 64, select: false })
  MensajeId: string;

  @Column({ type: 'char', length: 1 })
  Tipo: 'S' | 'G' | 'T' | 'C';

  @Column({ type: 'char', length: 10 })
  Fecha: string;

  @Column({ type: 'decimal', precision: 18, scale: 2, transformer: decimalTransformer })
  Monto: number;

  @Column({ type: 'varchar', length: 4, nullable: true })
  Cuenta: string | null;

  @Column({ type: 'varchar', length: 4, nullable: true })
  Tarjeta: string | null;

  @Column({ type: 'nvarchar', length: 100, nullable: true })
  Detalle: string | null;

  /** 'HH:MM'. Fuera de las consultas normales: funciona aunque falte 018_hora.sql */
  @Column({ type: 'char', length: 5, nullable: true, select: false, insert: false })
  Hora?: string | null;

  /** El gasto que se creo (o ya existia) para una compra */
  @Column({ type: 'int', nullable: true })
  TransaccionId: number | null;
}
