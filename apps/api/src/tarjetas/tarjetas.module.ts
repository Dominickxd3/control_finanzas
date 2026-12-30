import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Tarjeta } from './entities/tarjeta.entity';
import { TarjetasService } from './tarjetas.service';
import { TarjetasController } from './tarjetas.controller';

@Module({
  imports: [TypeOrmModule.forFeature([Tarjeta])],
  controllers: [TarjetasController],
  providers: [TarjetasService],
  exports: [TarjetasService],
})
export class TarjetasModule {}
