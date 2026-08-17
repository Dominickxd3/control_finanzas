import {
  IsDateString,
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

/* ============================================================================
   DTO: CREAR META DE AHORRO
   ----------------------------------------------------------------------------
   FechaLimite opcional en formato ISO (solo fecha: "2026-12-31").
============================================================================ */

export class CrearMetaAhorroDto {
  @IsString({ message: 'El nombre es obligatorio' })
  @MinLength(2, { message: 'El nombre debe tener al menos 2 caracteres' })
  @MaxLength(100, { message: 'El nombre no puede exceder 100 caracteres' })
  Nombre: string;

  @IsNumber({ maxDecimalPlaces: 2 }, { message: 'MontoObjetivo debe ser numerico' })
  @Min(0.01, { message: 'El monto objetivo debe ser mayor a 0' })
  MontoObjetivo: number;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 }, { message: 'MontoActual debe ser numerico' })
  @Min(0, { message: 'El monto actual no puede ser negativo' })
  MontoActual?: number;

  @IsOptional()
  @IsDateString({}, { message: 'FechaLimite debe ser una fecha valida (ISO 8601)' })
  FechaLimite?: string;
}