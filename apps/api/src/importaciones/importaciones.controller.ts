import { Body, Controller, Delete, Get, HttpCode, Param, ParseIntPipe, Post, Put, UseGuards } from '@nestjs/common';
import { importacionSchema, plantillaSchema, type ImportacionInput, type Plantilla } from '@cf/shared';
import { AdministradorGuard } from '../accesos/administrador.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { ZodPipe } from '../common/pipes/zod.pipe';
import type { Usuario } from '../usuarios/entities/usuario.entity';
import { ImportacionesService } from './importaciones.service';

/** /api/importaciones: cada lectura avisa como salio; solo un administrador lo consulta. El archivo nunca llega aqui. */
@Controller('importaciones')
export class ImportacionesController {
  constructor(private readonly service: ImportacionesService) {}

  @Post()
  @HttpCode(200)
  async anotar(@CurrentUser() usuario: Usuario, @Body(new ZodPipe(importacionSchema)) dto: ImportacionInput) {
    await this.service.anotar(usuario.Id, dto);
    return { mensaje: 'Recibido' };
  }

  @Get()
  @UseGuards(AdministradorGuard)
  ver() {
    return this.service.ver();
  }

  /** Las necesita quien sube su boleta: se lee en su equipo */
  @Get('plantillas')
  plantillas() {
    return this.service.plantillas();
  }

  @Post('plantillas')
  @UseGuards(AdministradorGuard)
  crear(@Body(new ZodPipe(plantillaSchema)) dto: Plantilla) {
    return this.service.guardar(null, dto);
  }

  @Put('plantillas/:id')
  @UseGuards(AdministradorGuard)
  cambiar(@Param('id', ParseIntPipe) id: number, @Body(new ZodPipe(plantillaSchema)) dto: Plantilla) {
    return this.service.guardar(id, dto);
  }

  @Delete('plantillas/:id')
  @HttpCode(200)
  @UseGuards(AdministradorGuard)
  async eliminar(@Param('id', ParseIntPipe) id: number) {
    await this.service.eliminar(id);
    return { mensaje: 'Plantilla eliminada' };
  }
}
