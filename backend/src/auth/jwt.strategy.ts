import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { UsuariosService } from '../usuarios/usuarios.service';
import { JwtPayload } from './interfaces/auth.interface';

/* ============================================================================
   JWT STRATEGY (passport-jwt)
   ----------------------------------------------------------------------------
   - Extrae el Bearer token del header Authorization.
   - Valida la firma con JWT_SECRET del .env raiz.
   - Carga el Usuario desde la BD y lo inyecta en req.user
     (consumido por @CurrentUser()).
============================================================================ */

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    config: ConfigService,
    private readonly usuariosService: UsuariosService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: config.get<string>('JWT_SECRET', 'dev-secret-inseguro'),
    });
  }

  async validate(payload: JwtPayload) {
    const usuario = await this.usuariosService.findById(payload.sub);
    if (!usuario) return null; // usuario eliminado -> guard devuelve 401
    return usuario;
  }
}