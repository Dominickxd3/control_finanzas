import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import { Observable, tap } from 'rxjs';
import { EventsService } from './events.service';

/** Tras una escritura exitosa de un usuario autenticado, avisa a sus otras pantallas. */
@Injectable()
export class CambiosInterceptor implements NestInterceptor {
  constructor(private readonly events: EventsService) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const req = context.switchToHttp().getRequest<{ method: string; url: string; user?: { Id: number } }>();
    return next.handle().pipe(
      tap(() => {
        if (req.method === 'GET' || !req.user) return;
        const recurso = req.url.split('?')[0].split('/')[2];
        if (recurso) this.events.emitir(req.user.Id, recurso);
      }),
    );
  }
}
