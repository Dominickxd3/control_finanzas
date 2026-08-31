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
import { MetasAhorroService } from './metas-ahorro.service';
import { CrearMetaAhorroDto } from './dto/crear-meta-ahorro.dto';
import { ActualizarMetaAhorroDto } from './dto/actualizar-meta-ahorro.dto';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Usuario } from '../usuarios/entities/usuario.entity';

/* ============================================================================
   METAS AHORRO CONTROLLER - /api/metas-ahorro
   ----------------------------------------------------------------------------
   GET    /metas-ahorro        : listar metas del usuario (con Progreso)
   GET    /metas-ahorro/:id    : detalle
   POST   /metas-ahorro        : crear
   PATCH  /metas-ahorro/:id    : actualizar (incluye abonar MontoActual)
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

  @Get(':id/aportes')
  listarAportes(@CurrentUser() usuario: Usuario, @Param('id', ParseIntPipe) id: number) {
    return this.metasAhorroService.listarAportes(usuario.Id, id);
  }

  @Post()
  crear(@CurrentUser() usuario: Usuario, @Body() dto: CrearMetaAhorroDto) {
    return this.metasAhorroService.crear(usuario.Id, dto);
  }

  @Patch(':id')
  actualizar(
    @CurrentUser() usuario: Usuario,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: ActualizarMetaAhorroDto,
  ) {
    return this.metasAhorroService.actualizar(usuario.Id, id, dto);
  }

  @Delete(':id')
  eliminar(@CurrentUser() usuario: Usuario, @Param('id', ParseIntPipe) id: number) {
    return this.metasAhorroService.eliminar(usuario.Id, id);
  }
}