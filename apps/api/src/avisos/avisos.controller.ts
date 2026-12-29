import { Body, Controller, Get, Put } from '@nestjs/common';
import { correoAvisosSchema, type CorreoAvisosInput } from '@cf/shared';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { ZodPipe } from '../common/pipes/zod.pipe';
import type { Usuario } from '../usuarios/entities/usuario.entity';
import { AvisosService } from './avisos.service';

/* /api/correo-avisos: activar o apagar los avisos por correo del usuario. */
@Controller('correo-avisos')
export class AvisosController {
  constructor(private readonly avisos: AvisosService) {}

  @Get()
  ver(@CurrentUser() usuario: Usuario) {
    return this.avisos.estado(usuario);
  }

  @Put()
  cambiar(@CurrentUser() usuario: Usuario, @Body(new ZodPipe(correoAvisosSchema)) dto: CorreoAvisosInput) {
    return this.avisos.activar(usuario, dto.Activo);
  }
}
