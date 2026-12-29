import { Controller, MessageEvent, Sse } from '@nestjs/common';
import type { Observable } from 'rxjs';
import { EventsService } from './events.service';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Usuario } from '../usuarios/entities/usuario.entity';

/** GET /api/events (requiere JWT en el header Authorization). */
@Controller('events')
export class EventsController {
  constructor(private readonly events: EventsService) {}

  @Sse()
  escuchar(@CurrentUser() usuario: Usuario): Observable<MessageEvent> {
    return this.events.flujo(usuario.Id);
  }
}
