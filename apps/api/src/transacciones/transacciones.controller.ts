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
import {
  filtrosTransaccionSchema,
  importarSchema,
  transaccionParcialSchema,
  transaccionSchema,
  type FiltrosTransaccion,
  type ImportarInput,
  type TransaccionInput,
} from '@cf/shared';
import { ZodPipe } from '../common/pipes/zod.pipe';
import { TransaccionesService } from './transacciones.service';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Usuario } from '../usuarios/entities/usuario.entity';

/* ============================================================================
   TRANSACCIONES CONTROLLER - /api/transacciones
   ----------------------------------------------------------------------------
   GET    /transacciones      : listar con filtros (?tipo, ?categoriaId, ...)
   GET    /transacciones/:id  : detalle
   POST   /transacciones      : crear
   POST   /transacciones/importar : crear varios gastos de una tarjeta
   PATCH  /transacciones/:id  : actualizar
   DELETE /transacciones/:id  : eliminar
============================================================================ */

@Controller('transacciones')
export class TransaccionesController {
  constructor(private readonly transaccionesService: TransaccionesService) {}

  @Get()
  listar(
    @CurrentUser() usuario: Usuario,
    @Query(new ZodPipe(filtrosTransaccionSchema)) filtros: FiltrosTransaccion,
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
    @Body(new ZodPipe(transaccionSchema)) dto: TransaccionInput,
  ) {
    return this.transaccionesService.crear(usuario.Id, dto);
  }

  @Post('importar')
  importar(@CurrentUser() usuario: Usuario, @Body(new ZodPipe(importarSchema)) dto: ImportarInput) {
    return this.transaccionesService.importar(usuario.Id, dto);
  }

  @Patch(':id')
  actualizar(
    @CurrentUser() usuario: Usuario,
    @Param('id', ParseIntPipe) id: number,
    @Body(new ZodPipe(transaccionParcialSchema)) dto: Partial<TransaccionInput>,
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