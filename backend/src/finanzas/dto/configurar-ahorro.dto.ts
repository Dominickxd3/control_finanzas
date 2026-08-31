import { IsIn, IsNumber, Min } from 'class-validator';

/* ============================================================================
   DTO: CONFIGURAR AHORRO OBJETIVO
============================================================================ */

const PERIODICIDADES = ['DIARIO', 'SEMANAL', 'QUINCENAL', 'MENSUAL', 'ANUAL'] as const;

export class ConfigurarAhorroDto {
  @IsNumber({ maxDecimalPlaces: 2 }, { message: 'Monto debe ser numerico' })
  @Min(0.01, { message: 'El monto debe ser mayor a 0' })
  Monto: number;

  @IsIn(PERIODICIDADES as unknown as string[], { message: 'Periodicidad no valida' })
  Periodicidad: (typeof PERIODICIDADES)[number];
}