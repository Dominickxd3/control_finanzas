import { SetMetadata } from '@nestjs/common';

/** Marca una ruta como publica (exenta del guard JWT global). */
export const IS_PUBLIC_KEY = 'isPublic';

export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);