import {
  IsDateString,
  IsInt,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';

/* ============================================================================
   DTO: CREAR TRANSACCION
   ----------------------------------------------------------------------------
   Monto SIEMPRE positivo; el tipo I/G lo define la categoria elegida.
   Fecha acepta ISO 8601 (ej: "2026-08-16T14:30:00").
============================================================================ */

export class CrearTransaccionDto {
  @IsInt({ message: 'CategoriaId debe ser un numero entero' })
  @IsPositive({ message: 'CategoriaId debe ser mayor a 0' })
  CategoriaId: number;

  @IsNumber({ maxDecimalPlaces: 2 }, { message: 'Monto debe ser numerico' })
  @Min(0.01, { message: 'El monto debe ser mayor a 0' })
  Monto: number;

  @IsDateString({}, { message: 'Fecha debe ser una fecha valida (ISO 8601)' })
  Fecha: string;

  @IsOptional()
  @IsString()
  @MaxLength(255, { message: 'La descripcion no puede exceder 255 caracteres' })
  Descripcion?: string;
}