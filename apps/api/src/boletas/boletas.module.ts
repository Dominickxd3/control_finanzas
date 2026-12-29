import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { BoletasController } from './boletas.controller';
import { BoletasService } from './boletas.service';
import { Boleta, BoletaExtra } from './entities/boleta.entity';

@Module({
  imports: [TypeOrmModule.forFeature([Boleta, BoletaExtra])],
  controllers: [BoletasController],
  providers: [BoletasService],
})
export class BoletasModule {}
