import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';
import type { Motivo } from '@cf/shared';
import { utcTransformer } from '../../common/transformers/utc.transformer';

/** Tabla dbo.Importaciones (025_importaciones.sql). Como salio cada lectura, sin nada de lo que decia el archivo. */
@Entity('Importaciones')
export class Importacion {
  @PrimaryGeneratedColumn()
  Id: number;

  @Column({ type: 'int' })
  UsuarioId: number;

  /** La pone la base */
  @Column({ type: 'datetime2', insert: false, transformer: utcTransformer })
  Fecha: Date;

  @Column({ type: 'varchar', length: 10 })
  Tipo: 'ESTADO' | 'BOLETA';

  @Column({ type: 'varchar', length: 5 })
  Formato: 'PDF' | 'EXCEL';

  @Column({ type: 'nvarchar', length: 40, nullable: true })
  Banco: string | null;

  @Column({ type: 'int', nullable: true })
  PlantillaId: number | null;

  /** null: se leyo bien */
  @Column({ type: 'varchar', length: 20, nullable: true })
  Motivo: Motivo | null;

  @Column({ type: 'int' })
  Leidos: number;
}
