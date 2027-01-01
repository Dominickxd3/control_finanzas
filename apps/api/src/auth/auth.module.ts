import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { ConfigModule, ConfigService } from '@nestjs/config';

import { UsuariosModule } from '../usuarios/usuarios.module';
import { AccesosModule } from '../accesos/accesos.module';
import { EventsModule } from '../events/events.module';
import { GoogleService } from './google.service';
import { AuthService } from './auth.service';
import { AuthController } from './auth.controller';
import { secretoJwt } from './secreto';
import { JwtStrategy } from './jwt.strategy';

/* ============================================================================
   AUTH MODULE
   ----------------------------------------------------------------------------
   JwtModule registrado global (exports) para que cualquier modulo pueda
   firmar tokens si lo necesita en el futuro.
============================================================================ */

@Module({
  imports: [
    UsuariosModule,
    AccesosModule,
    EventsModule,
    PassportModule.register({ defaultStrategy: 'jwt' }),
    JwtModule.registerAsync({
      global: true,
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        secret: secretoJwt(config),
        signOptions: { expiresIn: '7d' },
      }),
    }),
  ],
  controllers: [AuthController],
  providers: [AuthService, GoogleService, JwtStrategy],
  exports: [AuthService],
})
export class AuthModule {}