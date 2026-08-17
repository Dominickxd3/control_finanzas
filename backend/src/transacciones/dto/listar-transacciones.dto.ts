import { Transform } from 'class-transformer';
import { IsDateString, IsIn, IsInt, IsOptional, IsPositive } from 'class-validator';

/* ============================================================================
   DTO: FILTROS DE LISTADO DE TRANSACCIONES (query params)
   ----------------------------------------------------------------------------
   Uso: GET /api/transacciones?tipo=G&categoriaId=3&desde=2026-08-01&hasta=2026-08-31
   Los numeros llegan como string por URL -> Transform los convierte.
============================================================================ */

export class ListarTransaccionesDto {
  @IsOptional()
  @IsIn(['I', 'G'], { message: 'El tipo debe ser I o G' })
  tipo?: 'I' | 'G';

  @IsOptional()
  @Transform(({ value }) => Number(value))
  @IsInt()
  @IsPositive()
  categoriaId?: number;

  @IsOptional()
  @IsDateString()
  desde?: string;

  @IsOptional()
  @IsDateString()
  hasta?: string;
}