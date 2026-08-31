import {
  IsBoolean,
  IsDateString,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

/* ============================================================================
   DTO: CREAR GASTO RECURRENTE
============================================================================ */

const PERIODICIDADES = [
  'DIARIO',
  'SEMANAL',
  'QUINCENAL',
  'MENSUAL',
  'ANUAL',
  'UNICO',
  'IRREGULAR',
] as const;

export class CrearGastoRecurrenteDto {
  @IsOptional()
  @IsInt({ message: 'CategoriaId debe ser un numero entero' })
  @IsPositive()
  CategoriaId?: number;

  @IsString({ message: 'El nombre es obligatorio' })
  @MinLength(2, { message: 'El nombre debe tener al menos 2 caracteres' })
  @MaxLength(100, { message: 'El nombre no puede exceder 100 caracteres' })
  Nombre: string;

  @IsNumber({ maxDecimalPlaces: 2 }, { message: 'Monto debe ser numerico' })
  @Min(0.01, { message: 'El monto debe ser mayor a 0' })
  Monto: number;

  @IsIn(PERIODICIDADES as unknown as string[], { message: 'Periodicidad no valida' })
  Periodicidad: (typeof PERIODICIDADES)[number];

  @IsDateString({}, { message: 'FechaInicio debe ser una fecha valida (YYYY-MM-DD)' })
  FechaInicio: string;

  @IsOptional()
  @IsDateString({}, { message: 'FechaFin debe ser una fecha valida (YYYY-MM-DD)' })
  FechaFin?: string;

  @IsOptional()
  @IsInt({ message: 'DiaMes debe ser un numero entero' })
  @Min(1)
  @Max(31)
  DiaMes?: number;

  @IsOptional()
  @IsBoolean()
  Activo?: boolean;
}