import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Tarjeta } from './entities/tarjeta.entity';
import { TarjetaCambio } from './entities/tarjeta-cambio.entity';
import { EstadoTarjeta, PagoTarjeta } from './entities/estado-tarjeta.entity';
import { EstadosTarjetaController } from './estados-tarjeta.controller';
import { EstadosTarjetaService } from './estados-tarjeta.service';
import { TarjetasService } from './tarjetas.service';
import { TarjetasController } from './tarjetas.controller';

@Module({
  imports: [TypeOrmModule.forFeature([Tarjeta, TarjetaCambio, EstadoTarjeta, PagoTarjeta])],
  controllers: [TarjetasController, EstadosTarjetaController],
  providers: [TarjetasService, EstadosTarjetaService],
  exports: [TarjetasService, EstadosTarjetaService],
})
export class TarjetasModule {}
