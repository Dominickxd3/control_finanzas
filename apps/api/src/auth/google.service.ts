import { ForbiddenException, Injectable, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createRemoteJWKSet, errors, jwtVerify, type JWTVerifyGetKey } from 'jose';

/** Comprueba con las llaves publicas de Google el token que entrega su boton. */
@Injectable()
export class GoogleService {
  /** Las pruebas ponen aqui su propia llave */
  llaves: JWTVerifyGetKey = createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'));

  constructor(private readonly config: ConfigService) {}

  /** Identificador publico de la aplicacion en Google, o null si no se configuro. */
  get clientId(): string | null {
    return this.config.get<string>('GOOGLE_CLIENT_ID', '').trim() || null;
  }

  async identidad(token: string): Promise<{ email: string; nombre: string }> {
    if (!this.clientId) throw new ServiceUnavailableException('El ingreso con Google aún no está configurado');
    const { payload } = await jwtVerify(token, this.llaves, {
      audience: this.clientId,
      issuer: ['https://accounts.google.com', 'accounts.google.com'],
      algorithms: ['RS256'],
    }).catch((e) => {
      if (e instanceof errors.JOSEError && !(e instanceof errors.JWKSTimeout)) throw new UnauthorizedException('Google no confirmó su cuenta. Intente de nuevo');
      throw new ServiceUnavailableException('No se pudo consultar a Google. Intente de nuevo');
    });
    const email = String(payload.email ?? '');
    if (!email || payload.email_verified !== true) throw new ForbiddenException('El correo de esa cuenta de Google no está verificado');
    return { email, nombre: String(payload.name ?? email.split('@')[0]).slice(0, 100) };
  }
}
