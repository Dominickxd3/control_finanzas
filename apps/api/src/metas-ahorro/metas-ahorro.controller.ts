import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
} from '@nestjs/common';
import {
  abonoSchema,
  metaParcialSchema,
  metaSchema,
  type AbonoInput,
  type MetaInput,
  type MetaParcialInput,
} from '@cf/shared';
import { ZodPipe } from '../common/pipes/zod.pipe';
import { MetasAhorroService } from './metas-ahorro.service';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Usuario } from '../usuarios/entities/usuario.entity';

/* ============================================================================
   METAS AHORRO CONTROLLER - /api/metas-ahorro
   ----------------------------------------------------------------------------
   GET    /metas-ahorro        : listar metas del usuario (con Progreso)
   GET    /metas-ahorro/:id    : detalle
   POST   /metas-ahorro        : crear
   PATCH  /metas-ahorro/:id    : actualizar
   POST   /metas-ahorro/:id/abonos : sumar un abono
   DELETE /metas-ahorro/:id    : eliminar
============================================================================ */

@Controller('metas-ahorro')
export class MetasAhorroController {
  constructor(private readonly metasAhorroService: MetasAhorroService) {}

  @Get()
  listar(@CurrentUser() usuario: Usuario) {
    return this.metasAhorroService.listar(usuario.Id);
  }

  @Get(':id')
  obtener(@CurrentUser() usuario: Usuario, @Param('id', ParseIntPipe) id: number) {
    return this.metasAhorroService.obtener(usuario.Id, id);
  }

  @Post()
  crear(@CurrentUser() usuario: Usuario, @Body(new ZodPipe(metaSchema)) dto: MetaInput) {
    return this.metasAhorroService.crear(usuario.Id, dto);
  }

  @Post(':id/abonos')
  abonar(
    @CurrentUser() usuario: Usuario,
    @Param('id', ParseIntPipe) id: number,
    @Body(new ZodPipe(abonoSchema)) dto: AbonoInput,
  ) {
    return this.metasAhorroService.abonar(usuario.Id, id, dto.Monto);
  }

  @Patch(':id')
  actualizar(
    @CurrentUser() usuario: Usuario,
    @Param('id', ParseIntPipe) id: number,
    @Body(new ZodPipe(metaParcialSchema)) dto: MetaParcialInput,
  ) {
    return this.metasAhorroService.actualizar(usuario.Id, id, dto);
  }

  @Delete(':id')
  eliminar(@CurrentUser() usuario: Usuario, @Param('id', ParseIntPipe) id: number) {
    return this.metasAhorroService.eliminar(usuario.Id, id);
  }
}