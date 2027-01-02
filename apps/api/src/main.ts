import { resolve } from 'node:path';
import { NestFactory } from '@nestjs/core';
import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { AppModule } from './app.module';
import { configurarApp } from './app.setup';
import { servirWeb } from './web';

async function bootstrap() {
  const app = await NestFactory.create<NestFastifyApplication>(AppModule, new FastifyAdapter({ trustProxy: 'loopback' }), { // detras de IIS, la IP es la de la persona y no la del servidor
    forceCloseConnections: true, // cierra los flujos SSE al reiniciar
  });
  configurarApp(app);
  if (process.env.NODE_ENV === 'production') await servirWeb(app, resolve(process.cwd(), '..', 'web', 'dist'));

  const port = app.get(ConfigService).get<number>('API_PORT', 3001);
  // Publicada solo atiende a IIS, que esta en el mismo equipo: nadie llega a la API sin pasar por el
  // backlog: las que llegan juntas esperan su turno en vez de ser rechazadas (Windows solo amplia la fila con el maximo)
  await app.listen({ port, host: process.env.NODE_ENV === 'production' ? '127.0.0.1' : '0.0.0.0', backlog: 2_147_483_647 });
  new Logger('Bootstrap').log(`API ControlFinanzas escuchando en http://localhost:${port}/api`);
}

void bootstrap();
