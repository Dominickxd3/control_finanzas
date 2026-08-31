import { IsNumber, Min } from 'class-validator';

/* ============================================================================
   DTO: SIMULAR COMPRA ("¿puedo permitirme esto?")
============================================================================ */

export class SimularCompraDto {
  @IsNumber({ maxDecimalPlaces: 2 }, { message: 'Monto debe ser numerico' })
  @Min(0.01, { message: 'El monto debe ser mayor a 0' })
  monto: number;
}