import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { TransaccionesService } from './transacciones.service';
import { CrearTransaccionDto } from './dto/crear-transaccion.dto';
import { ActualizarTransaccionDto } from './dto/actualizar-transaccion.dto';
import { ListarTransaccionesDto } from './dto/listar-transacciones.dto';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Usuario } from '../usuarios/entities/usuario.entity';

/* ============================================================================
   TRANSACCIONES CONTROLLER - /api/transacciones
   ----------------------------------------------------------------------------
   GET    /transacciones      : listar con filtros (?tipo, ?categoriaId, ...)
   GET    /transacciones/:id  : detalle
   POST   /transacciones      : crear
   PATCH  /transacciones/:id  : actualizar
   DELETE /transacciones/:id  : eliminar
============================================================================ */

@Controller('transacciones')
export class TransaccionesController {
  constructor(private readonly transaccionesService: TransaccionesService) {}

  @Get()
  listar(
    @CurrentUser() usuario: Usuario,
    @Query() filtros: ListarTransaccionesDto,
  ) {
    return this.transaccionesService.listar(usuario.Id, filtros);
  }

  @Get(':id')
  obtener(
    @CurrentUser() usuario: Usuario,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.transaccionesService.obtener(usuario.Id, id);
  }

  @Post()
  crear(
    @CurrentUser() usuario: Usuario,
    @Body() dto: CrearTransaccionDto,
  ) {
    return this.transaccionesService.crear(usuario.Id, dto);
  }

  @Patch(':id')
  actualizar(
    @CurrentUser() usuario: Usuario,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: ActualizarTransaccionDto,
  ) {
    return this.transaccionesService.actualizar(usuario.Id, id, dto);
  }

  @Delete(':id')
  eliminar(
    @CurrentUser() usuario: Usuario,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.transaccionesService.eliminar(usuario.Id, id);
  }
}