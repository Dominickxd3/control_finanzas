import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';
import { decimalTransformer } from '../../common/transformers/decimal.transformer';
import type { Tarjeta } from './tarjeta.entity';

/** Como era una tarjeta antes de que el banco la cambiara (tabla de 020_cambios_tarjeta.sql). */
@Entity('TarjetaCambios')
export class TarjetaCambio {
  @PrimaryGeneratedColumn()
  Id: number;

  @Column({ type: 'int' })
  TarjetaId: number;

  @Column({ type: 'nvarchar', length: 60 })
  Alias: string;

  @Column({ type: 'char', length: 4 })
  Ultimos4: string;

  @Column({ type: 'varchar', length: 10, nullable: true })
  Marca: Tarjeta['Marca'];

  @Column({ type: 'decimal', precision: 18, scale: 2, nullable: true, transformer: decimalTransformer })
  LineaCredito: number | null;

  @Column({ type: 'tinyint', nullable: true })
  DiaCorte: number | null;

  @Column({ type: 'tinyint', nullable: true })
  DiaPago: number | null;

  /** Dia del cambio, AAAA-MM-DD */
  @Column({ type: 'date' })
  Hasta: string;
}
