import {
  IsBoolean,
  IsDateString,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

/* ============================================================================
   DTO: CREAR FUENTE DE INGRESO
   ----------------------------------------------------------------------------
   Monto >= 0 (0 = ingreso variable/irregular). FechaInicio es el ancla para
   calcular los próximos cobros según Periodicidad.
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

export class CrearFuenteIngresoDto {
  @IsString({ message: 'El nombre es obligatorio' })
  @MinLength(2, { message: 'El nombre debe tener al menos 2 caracteres' })
  @MaxLength(100, { message: 'El nombre no puede exceder 100 caracteres' })
  Nombre: string;

  @IsNumber({ maxDecimalPlaces: 2 }, { message: 'Monto debe ser numerico' })
  @Min(0, { message: 'El monto no puede ser negativo' })
  Monto: number;

  @IsIn(PERIODICIDADES as unknown as string[], { message: 'Periodicidad no valida' })
  Periodicidad: (typeof PERIODICIDADES)[number];

  @IsOptional()
  @IsBoolean({ message: 'EsFijo debe ser booleano' })
  EsFijo?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(50)
  TipoIngreso?: string;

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
  @IsString()
  @MaxLength(255)
  Notas?: string;

  @IsOptional()
  @IsBoolean()
  Activo?: boolean;
}