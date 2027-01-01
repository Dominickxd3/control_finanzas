import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AvisoEnviado } from '../avisos/entities/aviso-enviado.entity';
import { BuzonModule } from '../buzon/buzon.module';
import { CategoriasModule } from '../categorias/categorias.module';
import { EventsModule } from '../events/events.module';
import { TarjetasModule } from '../tarjetas/tarjetas.module';
import { TransaccionesModule } from '../transacciones/transacciones.module';
import { UsuariosModule } from '../usuarios/usuarios.module';
import { TelegramChat } from './entities/telegram-chat.entity';
import { TelegramApi } from './telegram.api';
import { TelegramController } from './telegram.controller';
import { TelegramService } from './telegram.service';

@Module({
  imports: [TypeOrmModule.forFeature([TelegramChat, AvisoEnviado]), EventsModule, BuzonModule, TarjetasModule, CategoriasModule, TransaccionesModule, UsuariosModule],
  controllers: [TelegramController],
  providers: [TelegramApi, TelegramService],
  exports: [TelegramService],
})
export class TelegramModule {}
