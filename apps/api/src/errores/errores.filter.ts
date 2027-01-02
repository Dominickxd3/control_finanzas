import { ArgumentsHost, Catch, HttpException } from '@nestjs/common';
import { BaseExceptionFilter, HttpAdapterHost } from '@nestjs/core';
import type { Usuario } from '../usuarios/entities/usuario.entity';
import { ErroresService } from './errores.service';

type Peticion = { method: string; user?: Usuario; routeOptions?: { url?: string }; headers: Record<string, string | undefined> };

/** Responde como siempre y, si la persona ya ingreso, anota que le fallo. La ruta va sin sus numeros. */
@Catch()
export class ErroresFilter extends BaseExceptionFilter {
  constructor(adaptador: HttpAdapterHost, private readonly errores: ErroresService) {
    super(adaptador.httpAdapter);
  }

  catch(e: unknown, host: ArgumentsHost): void {
    const req = host.switchToHttp().getRequest<Peticion>();
    const codigo = e instanceof HttpException ? e.getStatus() : 500;
    // En modo soporte no fue la persona quien lo tuvo; 401 es solo una sesion vencida
    if (req.user?.Id && !req.user.Soporte && codigo !== 401) {
      void this.errores.registrar(req.user.Id, { Lugar: `${req.method} ${req.routeOptions?.url ?? ''}`, Mensaje: explicar(e), Codigo: codigo, navegador: req.headers['user-agent'] });
    }
    super.catch(e, host);
  }
}

/** Lo que vio la persona. De un fallo interno solo su tipo: el detalle puede traer datos y ya queda en el registro del servidor. */
function explicar(e: unknown): string {
  if (!(e instanceof HttpException)) {
    const { name = 'Error', number } = (e ?? {}) as { name?: string; number?: number };
    return `Error interno (${name}${number ? `, base de datos` : ''})`;
  }
  const r = e.getResponse() as string | { message?: string | string[] };
  return [typeof r === 'string' ? r : (r.message ?? e.message)].flat().join('. ');
}
