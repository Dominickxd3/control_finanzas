import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { FinanzasService } from './finanzas.service';
import { FinanzasController } from './finanzas.controller';

import { Transaccion } from '../transacciones/entities/transaccion.entity';
import { MetaAhorro } from '../metas-ahorro/entities/meta-ahorro.entity';
import { FuenteIngreso } from './entities/fuente-ingreso.entity';
import { GastoRecurrente } from './entities/gasto-recurrente.entity';
import { Presupuesto } from './entities/presupuesto.entity';
import { AporteMeta } from './entities/aporte-meta.entity';
import { Cuenta } from './entities/cuenta.entity';
import { ConfiguracionAhorro } from './entities/configuracion-ahorro.entity';

/* ============================================================================
   FINANZAS MODULE
   ----------------------------------------------------------------------------
   Contexto acotado "Finanzas": copiloto financiero + configuración de
   ingresos con periodicidad, gastos recurrentes, presupuestos y ahorro.
============================================================================ */

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Transaccion,
      MetaAhorro,
      FuenteIngreso,
      GastoRecurrente,
      Presupuesto,
      AporteMeta,
      Cuenta,
      ConfiguracionAhorro,
    ]),
  ],
  controllers: [FinanzasController],
  providers: [FinanzasService],
  exports: [FinanzasService],
})
export class FinanzasModule {}