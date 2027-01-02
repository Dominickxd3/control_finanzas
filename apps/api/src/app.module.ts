import { resolve } from 'path';
import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { APP_GUARD } from '@nestjs/core';

import { AuthModule } from './auth/auth.module';
import { JwtAuthGuard } from './common/guards/jwt-auth.guard';
import { UsuariosModule } from './usuarios/usuarios.module';
import { CategoriasModule } from './categorias/categorias.module';
import { TransaccionesModule } from './transacciones/transacciones.module';
import { MetasAhorroModule } from './metas-ahorro/metas-ahorro.module';
import { DashboardModule } from './dashboard/dashboard.module';
import { TarjetasModule } from './tarjetas/tarjetas.module';
import { AvisosModule } from './avisos/avisos.module';
import { BoletasModule } from './boletas/boletas.module';
import { AccesosModule } from './accesos/accesos.module';
import { BuzonModule } from './buzon/buzon.module';
import { ErroresModule } from './errores/errores.module';
import { ImportacionesModule } from './importaciones/importaciones.module';
import { EventsModule } from './events/events.module';
import { SoporteModule } from './soporte/soporte.module';
import { VideosModule } from './videos/videos.module';
import { TelegramModule } from './telegram/telegram.module';

/* ============================================================================
   APP MODULE - Modulo raiz de la API NestJS
   ----------------------------------------------------------------------------
   - ConfigModule lee el archivo .env RAIZ del proyecto (../.env) segun lo
     acordado: un unico .env como fuente de configuracion.
   - TypeOrmModule.forRootAsync conecta a SQL Server (driver 'mssql') con las
     variables DB_* del .env. synchronize: false -> el esquema lo mantiene
     database/schema.sql, NUNCA auto-generamos tablas.
   - JwtAuthGuard global: todas las rutas exigen JWT salvo las marcadas
     @Public() (registro/login).
============================================================================ */

@Module({
  imports: [
    // Configuracion: busca apps/api/.env y luego el .env raiz del monorepo
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: [
        resolve(process.cwd(), '.env'), // apps/api/.env (si existiera)
        resolve(process.cwd(), '..', '..', '.env'), // .env raiz (fuente real)
      ],
    }),

    // Conexion a SQL Server
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        // DB_PORT viene del .env como string -> Number() obligatorio
        // (el driver tedious exige puerto numerico en options.port)
        const dbPort = Number(config.get<string>('DB_PORT', '1433'));

        return {
          type: 'mssql',
          host: config.get<string>('DB_SERVER', 'localhost'),
          port: dbPort,
          username: config.get<string>('DB_USER'),
          password: config.get<string>('DB_PASSWORD'),
          database: config.get<string>('DB_NAME'),
          options: {
            encrypt: config.get<string>('DB_ENCRYPT', 'false') === 'true',
            trustServerCertificate:
              config.get<string>('DB_TRUST_SERVER_CERTIFICATE', 'true') === 'true',
            port: dbPort, // repetido aqui por compatibilidad con tedious
          },
          pool: { max: 15, min: 5, idleTimeoutMillis: 60_000 }, // conexiones listas: abrir una cuesta mas que consultar
          autoLoadEntities: true,
          synchronize: false, // el esquema ya existe via database/schema.sql
          logging: false,
        };
      },
    }),

    // Modulos de la aplicacion
    UsuariosModule,
    AuthModule,
    CategoriasModule,
    TransaccionesModule,
    MetasAhorroModule,
    DashboardModule,
    TarjetasModule,
    BoletasModule,
    EventsModule,
    ErroresModule,
    ImportacionesModule,
    AccesosModule,
    AvisosModule,
    BuzonModule,
    TelegramModule,
    SoporteModule,
    VideosModule,
  ],
  providers: [
    // Guard global de JWT (las rutas @Public() quedan exentas)
    { provide: APP_GUARD, useClass: JwtAuthGuard },
  ],
})
export class AppModule {}