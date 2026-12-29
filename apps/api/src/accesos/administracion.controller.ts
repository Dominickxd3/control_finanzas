import { Body, Controller, Delete, Get, HttpCode, Param, ParseIntPipe, Patch, Post, UseGuards } from '@nestjs/common';
import { accesoUsuarioSchema, personaSchema, type AccesoUsuarioInput, type PersonaInput } from '@cf/shared';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { ZodPipe } from '../common/pipes/zod.pipe';
import type { Usuario } from '../usuarios/entities/usuario.entity';
import { AdministracionService } from './administracion.service';
import { AdministradorGuard } from './administrador.guard';

/** /api/administracion: solicitudes, personas con sus permisos, ingresos y sesiones. Las reglas estan en el servicio. */
@Controller('administracion')
@UseGuards(AdministradorGuard)
export class AdministracionController {
  constructor(private readonly administracion: AdministracionService) {}

  @Get()
  ver(@CurrentUser() yo: Usuario) {
    return this.administracion.ver(yo);
  }

  @Post('usuarios')
  async crear(@Body(new ZodPipe(personaSchema)) dto: PersonaInput) {
    return { Id: await this.administracion.crear(dto) };
  }

  @Patch('usuarios/:id')
  async cambiar(@CurrentUser() yo: Usuario, @Param('id', ParseIntPipe) id: number, @Body(new ZodPipe(accesoUsuarioSchema)) dto: AccesoUsuarioInput) {
    await this.administracion.cambiar(yo, id, dto);
    return { mensaje: 'Acceso actualizado' };
  }

  @Delete('usuarios/:id')
  async eliminar(@CurrentUser() yo: Usuario, @Param('id', ParseIntPipe) id: number) {
    await this.administracion.eliminar(yo, id);
    return { mensaje: 'Cuenta eliminada' };
  }

  @Post('sesiones/:id/cerrar')
  @HttpCode(200)
  async cerrarSesion(@Param('id', ParseIntPipe) id: number) {
    await this.administracion.cerrarSesion(id);
    return { mensaje: 'Sesión cerrada' };
  }

  @Delete('ingresos/:id')
  async eliminarIngreso(@Param('id', ParseIntPipe) id: number) {
    await this.administracion.eliminarIngreso(id);
    return { mensaje: 'Registro eliminado' };
  }
}
