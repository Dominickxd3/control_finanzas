import { IsIn, IsInt, IsNumber, IsOptional, IsString, Matches, Max, MaxLength, Min, MinLength } from 'class-validator';

export class CrearTarjetaDto {
  @IsString()
  @MinLength(2, { message: 'Indica el banco' })
  @MaxLength(60)
  Banco: string;

  @IsString()
  @MinLength(2, { message: 'El alias debe tener al menos 2 caracteres' })
  @MaxLength(60)
  Alias: string;

  @IsIn(['C', 'D'])
  Tipo: 'C' | 'D';

  @Matches(/^\d{4}$/, { message: 'Ingresa solo los ultimos 4 digitos' })
  Ultimos4: string;

  @IsIn(['PEN', 'USD'])
  Moneda: 'PEN' | 'USD';

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  LineaCredito?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(31)
  DiaCorte?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(31)
  DiaPago?: number;
}
