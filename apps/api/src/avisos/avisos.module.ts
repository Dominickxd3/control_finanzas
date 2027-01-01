import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { MetasAhorroModule } from '../metas-ahorro/metas-ahorro.module';
import { Tarjeta } from '../tarjetas/entities/tarjeta.entity';
import { Transaccion } from '../transacciones/entities/transaccion.entity';
import { EstadoTarjeta } from '../tarjetas/entities/estado-tarjeta.entity';
import { UsuariosModule } from '../usuarios/usuarios.module';
import { AvisosController } from './avisos.controller';
import { AvisosService } from './avisos.service';
import { CorreoService } from './correo.service';
import { AvisoEnviado } from './entities/aviso-enviado.entity';

@Module({
  imports: [TypeOrmModule.forFeature([AvisoEnviado, Transaccion, Tarjeta, EstadoTarjeta]), MetasAhorroModule, UsuariosModule],
  controllers: [AvisosController],
  providers: [AvisosService, CorreoService],
})
export class AvisosModule {}
