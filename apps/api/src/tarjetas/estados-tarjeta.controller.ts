import { Body, Controller, Get, Param, ParseIntPipe, Put } from '@nestjs/common';
import { estadoTarjetaSchema, type EstadoTarjetaInput } from '@cf/shared';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { ZodPipe } from '../common/pipes/zod.pipe';
import { Usuario } from '../usuarios/entities/usuario.entity';
import { EstadosTarjetaService } from './estados-tarjeta.service';

@Controller('estados-tarjeta')
export class EstadosTarjetaController {
  constructor(private readonly service: EstadosTarjetaService) {}

  @Get()
  listar(@CurrentUser() usuario: Usuario) {
    return this.service.listar(usuario.Id);
  }

  @Put(':id')
  guardar(@CurrentUser() usuario: Usuario, @Param('id', ParseIntPipe) id: number, @Body(new ZodPipe(estadoTarjetaSchema)) dto: EstadoTarjetaInput) {
    return this.service.guardar(usuario.Id, id, dto);
  }
}
