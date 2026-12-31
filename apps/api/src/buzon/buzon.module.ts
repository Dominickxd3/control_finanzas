import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CategoriasModule } from '../categorias/categorias.module';
import { EventsModule } from '../events/events.module';
import { TarjetasModule } from '../tarjetas/tarjetas.module';
import { UsuariosModule } from '../usuarios/usuarios.module';
import { BuzonController } from './buzon.controller';
import { BuzonService } from './buzon.service';
import { MovimientoCorreo } from './entities/movimiento-correo.entity';
import { LectorService } from './lector.service';

@Module({
  imports: [TypeOrmModule.forFeature([MovimientoCorreo]), EventsModule, TarjetasModule, CategoriasModule, UsuariosModule],
  controllers: [BuzonController],
  providers: [BuzonService, LectorService],
  exports: [BuzonService],
})
export class BuzonModule {}
