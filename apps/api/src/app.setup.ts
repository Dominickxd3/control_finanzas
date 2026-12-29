import type { NestFastifyApplication } from '@nestjs/platform-fastify';

/** Configuracion HTTP comun al arranque y a las pruebas. */
export function configurarApp(app: NestFastifyApplication): void {
  app.setGlobalPrefix('api');
  app.enableCors({
    origin: true,
    credentials: true,
    methods: ['GET', 'HEAD', 'POST', 'PATCH', 'PUT', 'DELETE'],
  });
}
