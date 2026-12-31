import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  clasificarSchema,
  filtrosTransaccionSchema,
  horasSchema,
  importarSchema,
  moverSchema,
  retirarSchema,
  transaccionParcialSchema,
  transaccionSchema,
  type ClasificarInput,
  type FiltrosTransaccion,
  type HorasInput,
  type ImportarInput,
  type MoverInput,
  type RetirarInput,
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
   POST   /transacciones/retirar  : eliminar varios
   POST   /transacciones/mover    : pasar varios a otra tarjeta
   POST   /transacciones/clasificar : poner la categoria de varios
   POST   /transacciones/horas    : completar la hora de varios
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

  @Post('retirar')
  @HttpCode(200)
  retirar(@CurrentUser() usuario: Usuario, @Body(new ZodPipe(retirarSchema)) dto: RetirarInput) {
    return this.transaccionesService.retirar(usuario.Id, dto.Ids);
  }

  @Post('mover')
  @HttpCode(200)
  mover(@CurrentUser() usuario: Usuario, @Body(new ZodPipe(moverSchema)) dto: MoverInput) {
    return this.transaccionesService.mover(usuario.Id, dto);
  }

  @Post('clasificar')
  @HttpCode(200)
  clasificar(@CurrentUser() usuario: Usuario, @Body(new ZodPipe(clasificarSchema)) dto: ClasificarInput) {
    return this.transaccionesService.clasificar(usuario.Id, dto);
  }

  @Post('horas')
  @HttpCode(200)
  horas(@CurrentUser() usuario: Usuario, @Body(new ZodPipe(horasSchema)) dto: HorasInput) {
    return this.transaccionesService.anotarHoras(usuario.Id, dto.Horas);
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