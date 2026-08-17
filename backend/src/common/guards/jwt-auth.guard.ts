import {
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthGuard } from '@nestjs/passport';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';

/* ============================================================================
   JWT AUTH GUARD
   ----------------------------------------------------------------------------
   Guard global que protege TODAS las rutas. Las rutas marcadas con el
   decorador @Public() (registro/login) quedan exentas de autenticacion.
============================================================================ */

@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') {
  constructor(private readonly reflector: Reflector) {
    super();
  }

  canActivate(context: ExecutionContext) {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;
    return super.canActivate(context);
  }

  handleRequest(err: any, user: any): any {
    if (err || !user) throw err || new UnauthorizedException('Credenciales invalidas');
    return user;
  }
}