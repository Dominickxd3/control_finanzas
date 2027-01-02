import type { Origen } from '../accesos/accesos.service';
import { sinPuerto } from './limite';

export type Peticion = { ip: string; headers: Record<string, string | undefined> };
/** Desde donde llega una peticion */
export const origenDe = (r: Peticion): Origen => ({ ip: sinPuerto(r.ip), navegador: r.headers['user-agent'] });
