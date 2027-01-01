import { Body, Controller, Get, HttpCode, Param, ParseIntPipe, Post, Req, UseGuards } from '@nestjs/common';
import { errorPantallaSchema, type ErrorPantallaInput } from '@cf/shared';
import { AdministradorGuard } from '../accesos/administrador.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { ZodPipe } from '../common/pipes/zod.pipe';
import type { Usuario } from '../usuarios/entities/usuario.entity';
import { ErroresService } from './errores.service';

/** /api/errores: cada pantalla avisa de lo que le fallo; solo un administrador los consulta. */
@Controller('errores')
export class ErroresController {
  constructor(private readonly errores: ErroresService) {}

  @Post()
  @HttpCode(200)
  async avisar(@CurrentUser() usuario: Usuario, @Body(new ZodPipe(errorPantallaSchema)) dto: ErrorPantallaInput, @Req() req: { headers: Record<string, string | undefined> }) {
    await this.errores.registrar(usuario.Id, { ...dto, navegador: req.headers['user-agent'] });
    return { mensaje: 'Recibido' };
  }

  @Get(':usuarioId')
  @UseGuards(AdministradorGuard)
  ver(@Param('usuarioId', ParseIntPipe) id: number) {
    return this.errores.de(id);
  }
}
