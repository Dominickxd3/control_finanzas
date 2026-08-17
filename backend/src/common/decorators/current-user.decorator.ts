import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import { Usuario } from '../../usuarios/entities/usuario.entity';

/* ============================================================================
   CURRENT USER DECORATOR
   ----------------------------------------------------------------------------
   Inyecta el usuario autenticado (objeto Usuario) en el handler.
   Uso: async metodo(@CurrentUser() usuario: Usuario)
============================================================================ */

export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): Usuario => {
    const request = ctx.switchToHttp().getRequest();
    return request.user as Usuario;
  },
);