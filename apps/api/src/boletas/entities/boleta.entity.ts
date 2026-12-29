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

/** Gratificacion y CTS (013_gratificacion_cts.sql): tabla aparte para no cambiar la clave de Boletas. */
@Entity('BoletasExtra')
export class BoletaExtra extends Boleta {
  @PrimaryColumn({ type: 'char', length: 1 })
  Tipo: 'G' | 'C';
}
