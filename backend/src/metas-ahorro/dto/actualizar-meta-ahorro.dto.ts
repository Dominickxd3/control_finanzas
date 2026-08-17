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
   DTO: ACTUALIZAR META DE AHORRO (todos opcionales)
   ----------------------------------------------------------------------------
   Sirve tambien para "abonar" a la meta enviando el nuevo MontoActual.
============================================================================ */

export class ActualizarMetaAhorroDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  Nombre?: string;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  MontoObjetivo?: number;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  MontoActual?: number;

  @IsOptional()
  @IsDateString({}, { message: 'FechaLimite debe ser una fecha valida (ISO 8601)' })
  FechaLimite?: string;
}