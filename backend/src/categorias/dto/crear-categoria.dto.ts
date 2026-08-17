import { IsHexColor, IsIn, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

/* ============================================================================
   DTO: CREAR CATEGORIA
   ----------------------------------------------------------------------------
   Tipo: 'I' (INGRESO) | 'G' (GASTO) - igual que el CHECK del schema.sql
============================================================================ */

export class CrearCategoriaDto {
  @IsString({ message: 'El nombre es obligatorio' })
  @MinLength(2, { message: 'El nombre debe tener al menos 2 caracteres' })
  @MaxLength(50, { message: 'El nombre no puede exceder 50 caracteres' })
  Nombre: string;

  @IsIn(['I', 'G'], { message: 'El tipo debe ser I (ingreso) o G (gasto)' })
  Tipo: 'I' | 'G';

  @IsOptional()
  @IsString()
  @MaxLength(50)
  Icono?: string;

  @IsOptional()
  @IsHexColor({ message: 'El color debe ser hexadecimal (#RRGGBB)' })
  Color?: string;
}