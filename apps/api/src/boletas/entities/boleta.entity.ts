import { Column, Entity, PrimaryColumn } from 'typeorm';
import { decimalTransformer } from '../../common/transformers/decimal.transformer';

@Entity('Boletas')
export class Boleta {
  @PrimaryColumn({ type: 'int' })
  UsuarioId: number;

  /** AAAA-MM */
  @PrimaryColumn({ type: 'char', length: 7 })
  Mes: string;

  @Column({ type: 'decimal', precision: 12, scale: 2, transformer: decimalTransformer })
  Ingresos: number;

  /** JSON: [{ Nombre, Monto }] */
  @Column({ type: 'nvarchar', length: 2000 })
  Descuentos: string;

  /** Ingreso creado con el neto (009_boleta_ingreso.sql). Fuera de las consultas normales. */
  @Column({ type: 'int', nullable: true, select: false, insert: false })
  TransaccionId?: number | null;
}
