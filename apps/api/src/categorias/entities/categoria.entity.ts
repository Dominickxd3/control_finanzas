import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';

/* ============================================================================
   ENTIDAD: Categorias (tabla dbo.Categorias del schema.sql)
   ----------------------------------------------------------------------------
   Catalogo GLOBAL compartido por todos los usuarios (sin UsuarioId).
   Tipo (CHAR(1)): 'I' = INGRESO | 'G' = GASTO (constraint CK_Categorias_Tipo)
============================================================================ */

@Entity('Categorias')
export class Categoria {
  @PrimaryGeneratedColumn()
  Id: number;

  @Column({ type: 'nvarchar', length: 50 })
  Nombre: string;

  @Column({ type: 'char', length: 1 })
  Tipo: 'I' | 'G';

  @Column({ type: 'nvarchar', length: 50, nullable: true })
  Icono: string | null;

  @Column({ type: 'char', length: 7, nullable: true, default: '#6B7280' })
  Color: string | null;
}