import { Controller, Get, HttpCode, Post } from '@nestjs/common';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import type { Usuario } from '../usuarios/entities/usuario.entity';
import { BuzonService } from './buzon.service';

/* /api/buzon: avisos del banco del usuario y su direccion de reenvio. */
@Controller('buzon')
export class BuzonController {
  constructor(private readonly buzon: BuzonService) {}

  @Get()
  ver(@CurrentUser() usuario: Usuario) {
    return this.buzon.estado(usuario.Id);
  }

  @Post('leer')
  @HttpCode(200)
  leer(@CurrentUser() usuario: Usuario) {
    return this.buzon.leerAhora(usuario.Id);
  }
}
