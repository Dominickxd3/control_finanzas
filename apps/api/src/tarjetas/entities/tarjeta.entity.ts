import type { CierreLeido } from '@cf/shared';
import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';
import { decimalTransformer } from '../../common/transformers/decimal.transformer';

/** Se guarda como '1111,2222' */
const listaTransformer = { to: (v?: string[] | null) => (v?.length ? v.join(',') : null), from: (v?: string | null) => (v ? v.split(',') : []) };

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
  Tipo: 'C' | 'D' | 'B';

  /** Vacio en las billeteras */
  @Column({ type: 'char', length: 4, nullable: true })
  Ultimos4: string | null;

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

  // Solo billeteras. Fuera de las consultas normales: las tarjetas funcionan aunque falte 011_billeteras.sql
  @Column({ type: 'int', nullable: true, select: false, insert: false })
  VinculadaId?: number | null;

  @Column({ type: 'decimal', precision: 18, scale: 2, nullable: true, transformer: decimalTransformer, select: false, insert: false })
  Fondos?: number | null;

  /** Los que tuvo antes de renovarla. Tambien aparte: puede faltar 012_numeros_anteriores.sql */
  @Column({ type: 'varchar', length: 100, nullable: true, select: false, insert: false, transformer: listaTransformer })
  NumerosAnteriores?: string[] | null;

  /** No es columna: lo agrega TarjetasService.listar desde EstadosTarjeta (022) */
  Cierres?: CierreLeido[];

  /** Debito: finales de su cuenta de ahorros. Puede faltar 015_cuenta_ahorros.sql */
  @Column({ type: 'varchar', length: 100, nullable: true, select: false, insert: false, transformer: listaTransformer })
  Cuentas?: string[] | null;
}
