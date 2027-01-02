import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Importacion } from './entities/importacion.entity';
import { PlantillaBoleta } from './entities/plantilla.entity';
import { ImportacionesController } from './importaciones.controller';
import { ImportacionesService } from './importaciones.service';

@Module({
  imports: [TypeOrmModule.forFeature([Importacion, PlantillaBoleta])],
  controllers: [ImportacionesController],
  providers: [ImportacionesService],
})
export class ImportacionesModule {}
