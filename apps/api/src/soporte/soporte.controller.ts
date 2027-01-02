import { Body, Controller, Get, HttpCode, Param, ParseIntPipe, Post, Req, UseGuards } from '@nestjs/common';
import { restablecerSchema, type RestablecerInput } from '@cf/shared';
import { AdministradorGuard } from '../accesos/administrador.guard';
import { SoporteService } from '../accesos/soporte.service';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { origenDe, type Peticion } from '../common/origen';
import { ZodPipe } from '../common/pipes/zod.pipe';
import type { Usuario } from '../usuarios/entities/usuario.entity';
import { ConfiguracionService } from './configuracion.service';

/** /api/administracion/personas/:id: su configuracion, sin montos, y entrar a ella. */
@Controller('administracion/personas/:id')
@UseGuards(AdministradorGuard)
export class PersonasController {
  constructor(private readonly configuracion: ConfiguracionService, private readonly soporte: SoporteService) {}

  @Get()
  ver(@Param('id', ParseIntPipe) id: number) {
    return this.configuracion.ver(id);
  }

  @Post('entrar')
  entrar(@CurrentUser() yo: Usuario, @Param('id', ParseIntPipe) id: number, @Req() req: Peticion) {
    return this.soporte.entrar(yo, id, origenDe(req));
  }

  @Post('restablecer')
  @HttpCode(200)
  async restablecer(@CurrentUser() yo: Usuario, @Param('id', ParseIntPipe) id: number, @Body(new ZodPipe(restablecerSchema)) dto: RestablecerInput, @Req() req: Peticion) {
    await this.configuracion.restablecer(yo, id, dto, origenDe(req));
    return { mensaje: 'Restablecido' };
  }
}

/** /api/soporte: quien entro a mi cuenta, y la salida del administrador. */
@Controller('soporte')
export class SoporteController {
  constructor(private readonly soporte: SoporteService) {}

  @Get()
  ver(@CurrentUser() usuario: Usuario) {
    return this.soporte.estado(usuario.Id);
  }

  /** Vuelve a la cuenta del administrador */
  @Post('salir')
  @HttpCode(200)
  async salir(@CurrentUser() usuario: Usuario) {
    await this.soporte.salir(usuario);
    return { mensaje: 'Salió de la cuenta' };
  }
}
