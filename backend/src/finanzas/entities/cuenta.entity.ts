import {
  Column,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { Usuario } from '../../usuarios/entities/usuario.entity';
import { decimalTransformer } from '../../common/transformers/decimal.transformer';

/* ============================================================================
   ENTIDAD: Cuentas (tabla dbo.Cuentas, migración 002)
   ----------------------------------------------------------------------------
   Fuentes de dinero (efectivo, banco, tarjeta, billetera digital). Preparada
   para una fase posterior: todavía no se enlaza a Transacciones.
============================================================================ */

export type TipoCuenta = 'EFECTIVO' | 'BANCO' | 'TARJETA' | 'BILLETERA';

@Entity('Cuentas')
export class Cuenta {
  @PrimaryGeneratedColumn()
  Id: number;

  @Column({ type: 'int' })
  UsuarioId: number;

  @Column({ type: 'nvarchar', length: 100 })
  Nombre: string;

  @Column({ type: 'nvarchar', length: 20 })
  Tipo: TipoCuenta;

  @Column({ type: 'decimal', precision: 18, scale: 2, default: 0, transformer: decimalTransformer })
  SaldoInicial: number;

  @Column({ type: 'char', length: 3, default: 'PEN' })
  Moneda: string;

  @Column({ type: 'bit', default: true })
  Activo: boolean;

  @ManyToOne(() => Usuario, { onDelete: 'NO ACTION' })
  @JoinColumn({ name: 'UsuarioId' })
  usuario: Usuario;
}