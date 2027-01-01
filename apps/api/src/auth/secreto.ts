import type { ConfigService } from '@nestjs/config';

/** Llave que firma las sesiones. Sin ella la API no arranca: una por defecto permitiria falsificarlas. */
export function secretoJwt(config: ConfigService): string {
  const secreto = config.get<string>('JWT_SECRET', '').trim();
  if (secreto.length < 16) throw new Error('Falta JWT_SECRET en .env (16 caracteres o mas)');
  return secreto;
}
