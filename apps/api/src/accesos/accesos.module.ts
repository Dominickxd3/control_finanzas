import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { EventsModule } from '../events/events.module';
import { UsuariosModule } from '../usuarios/usuarios.module';
import { AccesosService } from './accesos.service';
import { AdministracionController } from './administracion.controller';
import { AdministracionService } from './administracion.service';
import { Acceso } from './entities/acceso.entity';
import { Soporte } from './entities/soporte.entity';
import { SoporteService } from './soporte.service';

@Module({
  imports: [TypeOrmModule.forFeature([Acceso, Soporte]), UsuariosModule, EventsModule],
  controllers: [AdministracionController],
  providers: [AccesosService, AdministracionService, SoporteService],
  exports: [AccesosService, SoporteService],
})
export class AccesosModule {}
