import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import type { Usuario } from '../usuarios/entities/usuario.entity';

@Injectable()
export class AdministradorGuard implements CanActivate {
  canActivate(ctx: ExecutionContext): boolean {
    if (ctx.switchToHttp().getRequest<{ user?: Usuario }>().user?.Rol === 'A') return true;
    throw new ForbiddenException('Solo un administrador puede ver esta sección');
  }
}
