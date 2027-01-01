import { Body, Controller, Delete, ForbiddenException, Get, Headers, HttpCode, Post, Query, Req, ServiceUnavailableException } from '@nestjs/common';
import type { RawBodyRequest } from '@nestjs/common';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Public } from '../common/decorators/public.decorator';
import type { Usuario } from '../usuarios/entities/usuario.entity';
import { WhatsappService } from './whatsapp.service';
import { firmaValida, mensajes } from './webhook';

@Controller('whatsapp')
export class WhatsappController {
  constructor(private readonly whatsapp: WhatsappService) {}
  @Get()
  estado(@CurrentUser() u: Usuario) { return this.whatsapp.estado(u.Id); }
  @Post('enlace')
  @HttpCode(200)
  enlace(@CurrentUser() u: Usuario, @Body() body: { telefono?: string }) { return this.whatsapp.enlace(u.Id, body?.telefono); }
  @Delete()
  desconectar(@CurrentUser() u: Usuario) { return this.whatsapp.desconectar(u.Id); }

  @Public()
  @Get('webhook')
  verificar(@Query('hub.mode') modo: string, @Query('hub.verify_token') token: string, @Query('hub.challenge') reto: string) {
    if (!this.whatsapp.api.disponible || modo !== 'subscribe' || token !== this.whatsapp.api.verifyToken || typeof reto !== 'string')
      throw new ForbiddenException();
    return reto;
  }
  @Public()
  @Post('webhook')
  @HttpCode(200)
  async recibir(@Req() req: RawBodyRequest<{ body: unknown }>, @Headers('x-hub-signature-256') firma: string) {
    const api = this.whatsapp.api;
    if (!api.disponible || !firmaValida(req.rawBody, firma, api.appSecret)) throw new ForbiddenException();
    try {
      await Promise.all(mensajes(req.body, api.phoneId, api.businessId).map(m => this.whatsapp.recibir(m)));
    } catch { throw new ServiceUnavailableException('No se pudo reservar el mensaje'); }
    return { ok: true };
  }
}
