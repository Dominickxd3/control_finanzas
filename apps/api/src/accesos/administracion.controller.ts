import {
  Body, CanActivate, ConflictException, Controller, ExecutionContext, ForbiddenException, Get, HttpCode, Injectable,
  NotFoundException, Param, ParseIntPipe, Patch, Post, UseGuards,
} from '@nestjs/common';
import { accesoUsuarioSchema, type AccesoUsuarioInput } from '@cf/shared';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { ZodPipe } from '../common/pipes/zod.pipe';
import { EventsService } from '../events/events.service';
import type { Usuario } from '../usuarios/entities/usuario.entity';
import { UsuariosService } from '../usuarios/usuarios.service';
import { AccesosService } from './accesos.service';

@Injectable()
export class AdministradorGuard implements CanActivate {
  canActivate(ctx: ExecutionContext): boolean {
    if (ctx.switchToHttp().getRequest<{ user?: Usuario }>().user?.Rol === 'A') return true;
    throw new ForbiddenException('Solo un administrador puede ver esta sección');
  }
}

/** /api/administracion: solicitudes, permisos por persona, ingresos y sesiones. */
@Controller('administracion')
@UseGuards(AdministradorGuard)
export class AdministracionController {
  constructor(
    private readonly usuarios: UsuariosService,
    private readonly accesos: AccesosService,
    private readonly events: EventsService,
  ) {}

  @Get()
  async ver() {
    const [usuarios, resumen, accesos] = await Promise.all([this.usuarios.listar(), this.accesos.resumen(), this.accesos.listar(90)]);
    const de = new Map(resumen.map((r) => [r.UsuarioId, r]));
    return {
      usuarios: usuarios.map((u) => ({
        Id: u.Id, Nombre: u.Nombre, Email: u.Email, FechaCreacion: u.FechaCreacion, Estado: u.Estado, Rol: u.Rol,
        Bloqueados: u.Bloqueados?.split(',').filter(Boolean) ?? [],
        UltimoIngreso: de.get(u.Id)?.Ultimo ?? null,
        Sesiones: de.get(u.Id)?.Sesiones ?? 0,
      })),
      accesos,
    };
  }

  @Patch('usuarios/:id')
  async cambiar(@CurrentUser() yo: Usuario, @Param('id', ParseIntPipe) id: number, @Body(new ZodPipe(accesoUsuarioSchema)) dto: AccesoUsuarioInput) {
    // Asi siempre queda un administrador que pueda entrar
    if (id === yo.Id) throw new ConflictException('No puede cambiar su propio acceso');
    if (!(await this.usuarios.cambiarAcceso(id, dto))) throw new NotFoundException('Usuario no encontrado');
    if (dto.Estado && dto.Estado !== 'A') await this.accesos.cerrar({ UsuarioId: id });
    this.events.emitir(id, 'perfil'); // sus pantallas abiertas toman el cambio
    return { mensaje: 'Acceso actualizado' };
  }

  @Post('sesiones/:id/cerrar')
  @HttpCode(200)
  async cerrar(@Param('id', ParseIntPipe) id: number) {
    const acceso = await this.accesos.porId(id);
    if (!acceso) throw new NotFoundException('Sesión no encontrada');
    await this.accesos.cerrar({ Id: id });
    this.events.emitir(acceso.UsuarioId, 'perfil');
    return { mensaje: 'Sesión cerrada' };
  }
}
