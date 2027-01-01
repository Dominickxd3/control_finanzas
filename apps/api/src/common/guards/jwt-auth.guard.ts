import {
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthGuard } from '@nestjs/passport';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';
import { demasiados, Limite } from '../limite';

/* ============================================================================
   JWT AUTH GUARD
   ----------------------------------------------------------------------------
   Guard global que protege TODAS las rutas. Las rutas marcadas con el
   decorador @Public() (registro/login) quedan exentas de autenticacion.
============================================================================ */

@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') {
  /** Por usuario y minuto, entre desde donde entre */
  private readonly limite = new Limite(300, 60_000);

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

  handleRequest(err: any, user: any, _info: any, context: ExecutionContext): any {
    if (err || !user) throw err || new UnauthorizedException('Credenciales invalidas');
    const espera = this.limite.gastar(String(user.Id));
    if (espera) throw demasiados('Demasiadas consultas seguidas', espera);
    // Modulo que un administrador le quito: puede seguir viendo sus datos en Inicio, pero no cambiarlos
    const { method, url } = context.switchToHttp().getRequest<{ method: string; url: string }>();
    if (user.Bloqueados && method !== 'GET' && user.Bloqueados.split(',').includes(url.split('?')[0].split('/')[2].replace('estados-tarjeta', 'tarjetas'))) // los estados de cuenta son parte del Wallet
      throw new ForbiddenException('No tiene acceso a este módulo. Pídalo al administrador');
    return user;
  }
}