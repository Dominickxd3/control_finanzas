import { Body, Controller, Delete, Get, Param, Put } from '@nestjs/common';
import { boletaSchema, type BoletaInput } from '@cf/shared';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { ZodPipe } from '../common/pipes/zod.pipe';
import type { Usuario } from '../usuarios/entities/usuario.entity';
import { BoletasService } from './boletas.service';

/* /api/boletas: historial mes a mes. El PDF se lee en el navegador y nunca llega aqui. */
@Controller('boletas')
export class BoletasController {
  constructor(private readonly service: BoletasService) {}

  @Get()
  listar(@CurrentUser() usuario: Usuario) {
    return this.service.listar(usuario.Id);
  }

  @Put()
  guardar(@CurrentUser() usuario: Usuario, @Body(new ZodPipe(boletaSchema)) dto: BoletaInput) {
    return this.service.guardar(usuario.Id, dto);
  }

  @Delete(':mes')
  eliminar(@CurrentUser() usuario: Usuario, @Param('mes') mes: string) {
    return this.service.eliminar(usuario.Id, mes);
  }
}
