import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';

/** Tabla dbo.PlantillasBoleta (025_importaciones.sql): lo propio de la boleta de una empresa. */
@Entity('PlantillasBoleta')
export class PlantillaBoleta {
  @PrimaryGeneratedColumn()
  Id: number;

  @Column({ type: 'nvarchar', length: 60 })
  Empresa: string;

  @Column({ type: 'nvarchar', length: 80 })
  Detecta: string;

  @Column({ type: 'simple-json' })
  Conceptos: { Busca: string; Nombre: string; Adelanto?: true }[];
}
