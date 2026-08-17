import {
  Column,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { Usuario } from '../../usuarios/entities/usuario.entity';
import { Categoria } from '../../categorias/entities/categoria.entity';
import { decimalTransformer } from '../../common/transformers/decimal.transformer';

/* ============================================================================
   ENTIDAD: Transacciones (tabla dbo.Transacciones del schema.sql)
   ----------------------------------------------------------------------------
   Monto DECIMAL(18,2) SIEMPRE positivo; el signo lo define la categoria
   (Tipo 'I' ingresa dinero, 'G' lo resta). Con transformer decimal ->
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

  // Relaciones: se cargan on-demand via { relations: ['categoria'] }
  @ManyToOne(() => Usuario, { onDelete: 'NO ACTION' })
  @JoinColumn({ name: 'UsuarioId' })
  usuario: Usuario;

  @ManyToOne(() => Categoria, { onDelete: 'NO ACTION' })
  @JoinColumn({ name: 'CategoriaId' })
  categoria: Categoria;
}