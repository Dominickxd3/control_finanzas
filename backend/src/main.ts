import { NestFactory } from '@nestjs/core';
import { Logger, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AppModule } from './app.module';

/* ============================================================================
   MAIN - Bootstrap de la API
   ----------------------------------------------------------------------------
   - ValidationPipe global: valida todos los DTO con class-validator;
     whitelist descarta propiedades no declaradas en los DTO.
   - CORS abierto: el frontend Next.js (puerto distinto) consumira la API.
   - Puerto API_PORT del .env raiz (default 3001).
============================================================================ */

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  const config = app.get(ConfigService);
  const logger = new Logger('Bootstrap');

  app.setGlobalPrefix('api');

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      transformOptions: { enableImplicitConversion: true },
    }),
  );

  app.enableCors({
    origin: true,
    credentials: true,
  });

  const port = config.get<number>('API_PORT', 3001);
  await app.listen(port);
  logger.log(`API ControlFinanzas escuchando en http://localhost:${port}/api`);
}

void bootstrap();