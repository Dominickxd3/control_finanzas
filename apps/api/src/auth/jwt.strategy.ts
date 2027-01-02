import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { UsuariosService } from '../usuarios/usuarios.service';
import { AccesosService } from '../accesos/accesos.service';
import { SoporteService, type TokenSoporte } from '../accesos/soporte.service';
import { secretoJwt } from './secreto';
import type { Usuario } from '../usuarios/entities/usuario.entity';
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
    private readonly soporte: SoporteService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: secretoJwt(config),
    });
  }

  /** Al abrir una pantalla salen muchas consultas juntas de la misma sesion: se revisa una vez para las que llegan a la par, nunca para las siguientes */
  private readonly revisando = new Map<string, Promise<Usuario | null>>();

  async validate(payload: JwtPayload) {
    // Un administrador mirando la cuenta de otra persona: con sus propias reglas, mas estrictas
    if (payload.sop || payload.adm) return this.soporte.validar(payload as TokenSoporte);
    const clave = `${payload.sub}:${payload.sid ?? ''}`;
    let revision = this.revisando.get(clave);
    if (!revision) {
      revision = this.revisar(payload).finally(() => this.revisando.delete(clave));
      this.revisando.set(clave, revision);
    }
    const usuario = await revision;
    return usuario && Object.assign(Object.create(Object.getPrototypeOf(usuario) as object) as Usuario, usuario); // cada consulta con su copia
  }

  private async revisar(payload: JwtPayload): Promise<Usuario | null> {
    const usuario = await this.usuariosService.findById(payload.sub);
    if (!usuario) return null; // usuario eliminado -> guard devuelve 401
    if (usuario.Estado === undefined) return usuario; // sin 010 no hay control de accesos
    // Aceptado y con la sesion abierta: al bloquearlo o cerrarla, deja de entrar en la siguiente peticion
    if (usuario.Estado !== 'A' || !payload.sid || !(await this.accesos.abierta(payload.sid, usuario.Id))) return null;
    return Object.assign(usuario, { Sesion: payload.sid });
  }
}