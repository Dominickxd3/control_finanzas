import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { EventsModule } from '../events/events.module';
import { UsuariosModule } from '../usuarios/usuarios.module';
import { AccesosService } from './accesos.service';
import { AdministracionController } from './administracion.controller';
import { Acceso } from './entities/acceso.entity';

@Module({
  imports: [TypeOrmModule.forFeature([Acceso]), UsuariosModule, EventsModule],
  controllers: [AdministracionController],
  providers: [AccesosService],
  exports: [AccesosService],
})
export class AccesosModule {}
