import { Body, Controller, Delete, Get, Param, ParseIntPipe, Post } from '@nestjs/common';
import { TarjetasService } from './tarjetas.service';
import { CrearTarjetaDto } from './dto/crear-tarjeta.dto';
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
  crear(@CurrentUser() usuario: Usuario, @Body() dto: CrearTarjetaDto) {
    return this.service.crear(usuario.Id, dto);
  }

  @Delete(':id')
  eliminar(@CurrentUser() usuario: Usuario, @Param('id', ParseIntPipe) id: number) {
    return this.service.eliminar(usuario.Id, id);
  }
}
