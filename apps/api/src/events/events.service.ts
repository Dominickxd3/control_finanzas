import { Injectable, MessageEvent } from '@nestjs/common';
import { Observable, Subject, filter, map, merge, timer } from 'rxjs';

/** Avisos en tiempo real: solo dicen QUE cambio, nunca llevan datos financieros. */
@Injectable()
export class EventsService {
  private readonly cambios = new Subject<{ usuarioId: number; recurso: string }>();

  emitir(usuarioId: number, recurso: string): void {
    this.cambios.next({ usuarioId, recurso });
  }

  flujo(usuarioId: number): Observable<MessageEvent> {
    return merge(
      this.cambios.pipe(
        filter((c) => c.usuarioId === usuarioId),
        map((c) => ({ data: { recurso: c.recurso } })),
      ),
      // Latido para que proxies y navegadores no cierren la conexion. El primero sale ya: dice que los avisos si llegan
      timer(0, 25_000).pipe(map(() => ({ type: 'ping', data: {} }))),
    );
  }
}
