import { Controller, Delete, Get, HttpCode, Post } from '@nestjs/common';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import type { Usuario } from '../usuarios/entities/usuario.entity';
import { TelegramService } from './telegram.service';

/* /api/telegram: el Telegram del usuario que inicio sesion. */
@Controller('telegram')
export class TelegramController {
  constructor(private readonly telegram: TelegramService) {}

  @Get()
  ver(@CurrentUser() usuario: Usuario) {
    return this.telegram.estado(usuario.Id);
  }

  @Post('enlace')
  @HttpCode(200)
  enlace(@CurrentUser() usuario: Usuario) {
    return this.telegram.enlace(usuario.Id);
  }

  @Delete()
  desconectar(@CurrentUser() usuario: Usuario) {
    return this.telegram.desconectar(usuario.Id);
  }
}
