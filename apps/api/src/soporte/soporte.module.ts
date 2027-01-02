import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AccesosModule } from '../accesos/accesos.module';
import { Acceso } from '../accesos/entities/acceso.entity';
import { Boleta, BoletaExtra } from '../boletas/entities/boleta.entity';
import { MovimientoCorreo } from '../buzon/entities/movimiento-correo.entity';
import { EventsModule } from '../events/events.module';
import { EstadoTarjeta } from '../tarjetas/entities/estado-tarjeta.entity';
import { Tarjeta } from '../tarjetas/entities/tarjeta.entity';
import { TelegramChat } from '../telegram/entities/telegram-chat.entity';
import { TelegramModule } from '../telegram/telegram.module';
import { Transaccion } from '../transacciones/entities/transaccion.entity';
import { UsuariosModule } from '../usuarios/usuarios.module';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { CambiosInterceptor } from './cambios.interceptor';
import { ConfiguracionService } from './configuracion.service';
import { PersonasController, SoporteController } from './soporte.controller';

@Module({
  imports: [
    TypeOrmModule.forFeature([Tarjeta, EstadoTarjeta, Boleta, BoletaExtra, MovimientoCorreo, Transaccion, TelegramChat, Acceso]),
    AccesosModule, UsuariosModule, TelegramModule, EventsModule,
  ],
  controllers: [PersonasController, SoporteController],
  providers: [ConfiguracionService, { provide: APP_INTERCEPTOR, useClass: CambiosInterceptor }],
})
export class SoporteModule {}
