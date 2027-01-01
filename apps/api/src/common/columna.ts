import { Logger, ServiceUnavailableException } from '@nestjs/common';

const log = new Logger('Base de datos');
/** Lo que ve la persona: los nombres de archivos y tablas son internos y quedan solo en el registro del servidor. */
export const NO_DISPONIBLE = 'Esta función no está disponible por ahora. Avise al administrador.';

export function faltaScript(script: string): ServiceUnavailableException {
  log.error(`Falta ejecutar database/${script} en la base de datos`);
  return new ServiceUnavailableException(NO_DISPONIBLE);
}

/** SQL Server 207 (columna) o 208 (tabla) inexistente: es decir, falta ejecutar un script de database/. */
export function faltaColumna(e: unknown): boolean {
  return [207, 208].includes(codigoSql(e));
}

/** SQL Server 547: otra tabla aun tiene filas que dependen de esta. */
export const tieneDependientes = (e: unknown): boolean => codigoSql(e) === 547;

function codigoSql(e: unknown): number {
  const error = e as { number?: number; driverError?: { number?: number } } | null;
  return error?.driverError?.number ?? error?.number ?? 0;
}

export function exigirScript(e: unknown, script: string): never {
  if (faltaColumna(e)) throw faltaScript(script);
  throw e;
}
