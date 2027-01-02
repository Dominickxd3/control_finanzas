import { CallHandler, ExecutionContext, HttpException, Injectable, NestInterceptor } from '@nestjs/common';
import { queCambia } from '@cf/shared';
import { catchError, from, type Observable, switchMap } from 'rxjs';
import { SoporteService } from '../accesos/soporte.service';
import { origenDe, type Peticion } from '../common/origen';
import type { Usuario } from '../usuarios/entities/usuario.entity';

/** Anota lo que un administrador cambia dentro de otra cuenta, antes de hacerlo. Si se rechazo, no cambio nada y se quita. */
@Injectable()
export class CambiosInterceptor implements NestInterceptor {
  constructor(private readonly soporte: SoporteService) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() !== 'http') return next.handle();
    const req = context.switchToHttp().getRequest<Peticion & { method: string; url: string; user?: Usuario }>();
    const que = req.user?.Soporte && req.method !== 'GET' ? queCambia(req.url.replace(/^\/api/, '')) : null;
    if (!que) return next.handle();
    return from(this.soporte.anotarCambio(req.user!, que, origenDe(req))).pipe(
      switchMap((fila) => next.handle().pipe(catchError(async (e: unknown) => {
        if (fila && e instanceof HttpException && e.getStatus() < 500) await this.soporte.quitarCambio(fila);
        throw e;
      }))),
    );
  }
}
