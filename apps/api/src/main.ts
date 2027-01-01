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
    rawBody: true, // Firma HMAC de los webhooks: conservar los bytes originales
    forceCloseConnections: true, // cierra los flujos SSE al reiniciar
  });
  configurarApp(app);
  if (process.env.NODE_ENV === 'production') await servirWeb(app, resolve(process.cwd(), '..', 'web', 'dist'));

  const port = app.get(ConfigService).get<number>('API_PORT', 3001);
  await app.listen(port, '0.0.0.0');
  new Logger('Bootstrap').log(`API ControlFinanzas escuchando en http://localhost:${port}/api`);
}

void bootstrap();
