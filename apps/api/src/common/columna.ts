import { ServiceUnavailableException } from '@nestjs/common';

/** SQL Server 207 (columna) o 208 (tabla) inexistente: es decir, falta ejecutar un script de database/. */
export function faltaColumna(e: unknown): boolean {
  const error = e as { number?: number; driverError?: { number?: number } } | null;
  return [207, 208].includes(error?.driverError?.number ?? error?.number ?? 0);
}

export function exigirScript(e: unknown, script: string): never {
  if (faltaColumna(e)) throw new ServiceUnavailableException(`Falta ejecutar database/${script} en la base de datos`);
  throw e;
}
