import {
  IsBoolean,
  IsDateString,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsPositive,
  Min,
} from 'class-validator';

/* ============================================================================
   DTO: CREAR PRESUPUESTO
============================================================================ */

const PERIODICIDADES = ['DIARIO', 'SEMANAL', 'QUINCENAL', 'MENSUAL', 'ANUAL'] as const;

export class CrearPresupuestoDto {
  @IsOptional()
  @IsInt({ message: 'CategoriaId debe ser un numero entero' })
  @IsPositive()
  CategoriaId?: number;

  @IsIn(PERIODICIDADES as unknown as string[], { message: 'Periodicidad no valida' })
  Periodicidad: (typeof PERIODICIDADES)[number];

  @IsNumber({ maxDecimalPlaces: 2 }, { message: 'Monto debe ser numerico' })
  @Min(0.01, { message: 'El monto debe ser mayor a 0' })
  Monto: number;

  @IsDateString({}, { message: 'FechaInicio debe ser una fecha valida (YYYY-MM-DD)' })
  FechaInicio: string;

  @IsOptional()
  @IsBoolean()
  Activo?: boolean;
}