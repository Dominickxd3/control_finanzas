import { ServiceUnavailableException } from '@nestjs/common';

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
  if (faltaColumna(e)) throw new ServiceUnavailableException(`Falta ejecutar database/${script} en la base de datos`);
  throw e;
}
