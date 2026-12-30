import {
  Column,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  type Relation,
} from 'typeorm';
import { Usuario } from '../../usuarios/entities/usuario.entity';
import { Categoria } from '../../categorias/entities/categoria.entity';
import { decimalTransformer } from '../../common/transformers/decimal.transformer';

/* ============================================================================
   ENTIDAD: Transacciones (tabla dbo.Transacciones del schema.sql)
   ----------------------------------------------------------------------------
   Monto DECIMAL(18,2); el signo lo define la categoria (Tipo 'I' ingresa
   dinero, 'G' lo resta). Negativo solo en una devolucion, con categoria 'G'. Con transformer decimal ->
   number.
============================================================================ */

@Entity('Transacciones')
export class Transaccion {
  @PrimaryGeneratedColumn()
  Id: number;

  @Column({ type: 'int' })
  UsuarioId: number;

  @Column({ type: 'int' })
  CategoriaId: number;

  @Column({ type: 'decimal', precision: 18, scale: 2, transformer: decimalTransformer })
  Monto: number;

  @Column({ type: 'datetime2' })
  Fecha: Date;

  @Column({ type: 'nvarchar', length: 255, nullable: true })
  Descripcion: string | null;

  /** Tarjeta con la que se pago. Fuera de las consultas normales: funciona aunque falte 007_neto_y_tarjeta.sql. */
  @Column({ type: 'int', nullable: true, select: false, insert: false })
  TarjetaId?: number | null;

  /** En que se gasto, solo con letras y numeros. Fuera de las consultas normales: funciona aunque falte 017_motivo.sql. */
  @Column({ type: 'nvarchar', length: 100, nullable: true, select: false, insert: false })
  Motivo?: string | null;

  /** 'HH:MM', si la dio el banco o Yape. Fuera de las consultas normales: funciona aunque falte 018_hora.sql. */
  @Column({ type: 'char', length: 5, nullable: true, select: false, insert: false })
  Hora?: string | null;

  // Relaciones: se cargan on-demand via { relations: ['categoria'] }
  @ManyToOne(() => Usuario, { onDelete: 'NO ACTION' })
  @JoinColumn({ name: 'UsuarioId' })
  usuario: Relation<Usuario>;

  @ManyToOne(() => Categoria, { onDelete: 'NO ACTION' })
  @JoinColumn({ name: 'CategoriaId' })
  categoria: Relation<Categoria>;
}