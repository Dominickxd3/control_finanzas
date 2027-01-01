import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';
import { decimalTransformer } from '../../common/transformers/decimal.transformer';

/** Un cierre de una tarjeta de credito, segun su estado de cuenta (022_estados_tarjeta.sql). */
@Entity('EstadosTarjeta')
export class EstadoTarjeta {
  @PrimaryGeneratedColumn()
  Id: number;

  @Column({ type: 'int' })
  TarjetaId: number;

  /** Dia del cierre, AAAA-MM-DD */
  @Column({ type: 'char', length: 10 })
  Hasta: string;

  /** Lo que habia que pagar. null si el estado no lo decia */
  @Column({ type: 'decimal', precision: 18, scale: 2, nullable: true, transformer: decimalTransformer })
  Total: number | null;

  /** Linea usada ese dia */
  @Column({ type: 'decimal', precision: 18, scale: 2, nullable: true, transformer: decimalTransformer })
  Utilizada: number | null;

  /** JSON: los pagos que ese estado ya desconto, [1000, 250.5] */
  @Column({ type: 'nvarchar', length: 'MAX', nullable: true })
  Descontados: string | null;
}

/** Un pago que recibio la tarjeta, segun los archivos del banco. */
@Entity('PagosTarjeta')
export class PagoTarjeta {
  @PrimaryGeneratedColumn()
  Id: number;

  @Column({ type: 'int' })
  TarjetaId: number;

  @Column({ type: 'char', length: 10 })
  Fecha: string;

  @Column({ type: 'decimal', precision: 18, scale: 2, transformer: decimalTransformer })
  Monto: number;
}
