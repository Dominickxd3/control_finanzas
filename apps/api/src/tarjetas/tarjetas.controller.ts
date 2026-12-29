import { Body, Controller, Delete, Get, Param, ParseIntPipe, Post, Put } from '@nestjs/common';
import { tarjetaSchema, type TarjetaInput } from '@cf/shared';
import { ZodPipe } from '../common/pipes/zod.pipe';
import { TarjetasService } from './tarjetas.service';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Usuario } from '../usuarios/entities/usuario.entity';

@Controller('tarjetas')
export class TarjetasController {
  constructor(private readonly service: TarjetasService) {}

  @Get()
  listar(@CurrentUser() usuario: Usuario) {
    return this.service.listar(usuario.Id);
  }

  @Post()
  crear(@CurrentUser() usuario: Usuario, @Body(new ZodPipe(tarjetaSchema)) dto: TarjetaInput) {
    return this.service.crear(usuario.Id, dto);
  }

  @Put(':id')
  actualizar(
    @CurrentUser() usuario: Usuario,
    @Param('id', ParseIntPipe) id: number,
    @Body(new ZodPipe(tarjetaSchema)) dto: TarjetaInput,
  ) {
    return this.service.actualizar(usuario.Id, id, dto);
  }

  @Delete(':id')
  eliminar(@CurrentUser() usuario: Usuario, @Param('id', ParseIntPipe) id: number) {
    return this.service.eliminar(usuario.Id, id);
  }
}
