import { Body, Controller, Delete, Get, HttpCode, Param, ParseIntPipe, Post, UseGuards } from '@nestjs/common';
import { videoSchema, type VideoInput } from '@cf/shared';
import { AdministradorGuard } from '../accesos/administrador.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { ZodPipe } from '../common/pipes/zod.pipe';
import type { Usuario } from '../usuarios/entities/usuario.entity';
import { VideosService } from './videos.service';

/** /api/videos: todos los ven; solo un administrador los publica, los quita y sabe quien los vio. */
@Controller('videos')
export class VideosController {
  constructor(private readonly videos: VideosService) {}

  @Get()
  listar(@CurrentUser() usuario: Usuario) {
    return this.videos.listar(usuario.Id, usuario.Rol === 'A' && !usuario.Soporte);
  }

  @Post()
  @UseGuards(AdministradorGuard)
  async publicar(@CurrentUser() usuario: Usuario, @Body(new ZodPipe(videoSchema)) dto: VideoInput) {
    await this.videos.publicar(usuario.Id, dto);
    return { mensaje: 'Video publicado' };
  }

  @Delete(':id')
  @UseGuards(AdministradorGuard)
  async quitar(@Param('id', ParseIntPipe) id: number) {
    await this.videos.quitar(id);
    return { mensaje: 'Video quitado' };
  }

  @Post(':id/visto')
  @HttpCode(200)
  async visto(@CurrentUser() usuario: Usuario, @Param('id', ParseIntPipe) id: number) {
    await this.videos.marcarVisto(usuario.Id, id);
    return { mensaje: 'Visto' };
  }
}
