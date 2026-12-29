import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';
import { decimalTransformer } from '../../common/transformers/decimal.transformer';

@Entity('Tarjetas')
export class Tarjeta {
  @PrimaryGeneratedColumn()
  Id: number;

  @Column({ type: 'int' })
  UsuarioId: number;

  @Column({ type: 'nvarchar', length: 60 })
  Banco: string;

  @Column({ type: 'nvarchar', length: 60 })
  Alias: string;

  @Column({ type: 'char', length: 1 })
  Tipo: 'C' | 'D';

  @Column({ type: 'char', length: 4 })
  Ultimos4: string;

  @Column({ type: 'varchar', length: 10, nullable: true })
  Marca: 'VISA' | 'MASTERCARD' | 'AMEX' | null;

  @Column({ type: 'char', length: 3 })
  Moneda: 'PEN' | 'USD';

  @Column({ type: 'decimal', precision: 18, scale: 2, nullable: true, transformer: decimalTransformer })
  LineaCredito: number | null;

  @Column({ type: 'tinyint', nullable: true })
  DiaCorte: number | null;

  @Column({ type: 'tinyint', nullable: true })
  DiaPago: number | null;
}
