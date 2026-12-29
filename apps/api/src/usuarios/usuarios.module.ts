import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Boleta } from '../boletas/entities/boleta.entity';
import { Usuario } from './entities/usuario.entity';
import { PlanMensualController } from './plan-mensual.controller';
import { UsuariosService } from './usuarios.service';

/* ============================================================================
   USUARIOS MODULE
   ----------------------------------------------------------------------------
   Provee UsuariosService (inyectado por Auth) y registra la entidad.
============================================================================ */

@Module({
  imports: [TypeOrmModule.forFeature([Usuario, Boleta])],
  controllers: [PlanMensualController],
  providers: [UsuariosService],
  exports: [UsuariosService],
})
export class UsuariosModule {}