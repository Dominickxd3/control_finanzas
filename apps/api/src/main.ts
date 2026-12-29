import { NestFactory } from '@nestjs/core';
import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { AppModule } from './app.module';
import { configurarApp } from './app.setup';

async function bootstrap() {
  const app = await NestFactory.create<NestFastifyApplication>(AppModule, new FastifyAdapter(), {
    forceCloseConnections: true, // cierra los flujos SSE al reiniciar
  });
  configurarApp(app);

  const port = app.get(ConfigService).get<number>('API_PORT', 3001);
  await app.listen(port, '0.0.0.0');
  new Logger('Bootstrap').log(`API ControlFinanzas escuchando en http://localhost:${port}/api`);
}

void bootstrap();
