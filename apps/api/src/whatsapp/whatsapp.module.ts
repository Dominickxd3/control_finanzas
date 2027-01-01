import { Module } from '@nestjs/common';
import { TelegramModule } from '../telegram/telegram.module';
import { UsuariosModule } from '../usuarios/usuarios.module';
import { EventsModule } from '../events/events.module';
import { WhatsappController } from './whatsapp.controller';
import { WhatsappService } from './whatsapp.service';

@Module({
  imports: [TelegramModule, UsuariosModule, EventsModule],
  controllers: [WhatsappController],
  providers: [WhatsappService],
})
export class WhatsappModule {}
