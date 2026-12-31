import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Tarjeta } from './entities/tarjeta.entity';
import { TarjetaCambio } from './entities/tarjeta-cambio.entity';
import { TarjetasService } from './tarjetas.service';
import { TarjetasController } from './tarjetas.controller';

@Module({
  imports: [TypeOrmModule.forFeature([Tarjeta, TarjetaCambio])],
  controllers: [TarjetasController],
  providers: [TarjetasService],
  exports: [TarjetasService],
})
export class TarjetasModule {}
