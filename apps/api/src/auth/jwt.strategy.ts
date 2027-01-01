import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { UsuariosService } from '../usuarios/usuarios.service';
import { AccesosService } from '../accesos/accesos.service';
import { secretoJwt } from './secreto';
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
    private readonly accesos: AccesosService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: secretoJwt(config),
    });
  }

  async validate(payload: JwtPayload) {
    const usuario = await this.usuariosService.findById(payload.sub);
    if (!usuario) return null; // usuario eliminado -> guard devuelve 401
    if (usuario.Estado === undefined) return usuario; // sin 010 no hay control de accesos
    // Aceptado y con la sesion abierta: al bloquearlo o cerrarla, deja de entrar en la siguiente peticion
    if (usuario.Estado !== 'A' || !payload.sid || !(await this.accesos.abierta(payload.sid, usuario.Id))) return null;
    return Object.assign(usuario, { Sesion: payload.sid });
  }
}