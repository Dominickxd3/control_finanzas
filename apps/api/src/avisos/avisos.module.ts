import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { BuzonModule } from '../buzon/buzon.module';
import { MetasAhorroModule } from '../metas-ahorro/metas-ahorro.module';
import { Transaccion } from '../transacciones/entities/transaccion.entity';
import { TarjetasModule } from '../tarjetas/tarjetas.module';
import { UsuariosModule } from '../usuarios/usuarios.module';
import { AvisosController } from './avisos.controller';
import { AvisosService } from './avisos.service';
import { CorreoService } from './correo.service';
import { AvisoEnviado } from './entities/aviso-enviado.entity';

@Module({
  imports: [TypeOrmModule.forFeature([AvisoEnviado, Transaccion]), BuzonModule, TarjetasModule, MetasAhorroModule, UsuariosModule],
  controllers: [AvisosController],
  providers: [AvisosService, CorreoService],
})
export class AvisosModule {}
