import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, MoreThan, Repository } from 'typeorm';
import type { UbicacionInput } from '@cf/shared';
import { exigirScript, faltaColumna } from '../common/columna';
import { aUtc, deUtc } from '../common/transformers/utc.transformer';
import { Acceso, type Resultado } from './entities/acceso.entity';

export const SCRIPT_ACCESOS = '010_control_accesos.sql';
/** Lo mismo que dura el token */
const VIGENCIA_MS = 7 * 86_400_000;
/** Sin ninguna señal se cierra. La web cierra a los 5 minutos sin uso y avisa como mucho cada minuto: el resto es margen. */
export const INACTIVA_MS = 7 * 60_000;

export type Origen = { ip?: string; navegador?: string; equipo?: string };
export type ResumenAcceso = { UsuarioId: number; Ultimo: Date | null; Sesiones: number };

@Injectable()
export class AccesosService implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger(AccesosService.name);
  /** Ultima peticion de cada sesion. En memoria: al reiniciar, cada una empieza a contar con su siguiente peticion. */
  private readonly vistas = new Map<number, number>();
  private reloj?: NodeJS.Timeout;

  constructor(@InjectRepository(Acceso) private readonly repo: Repository<Acceso>) {}

  onModuleInit(): void {
    this.reloj = setInterval(() => void this.cerrarInactivas().catch((e: Error) => this.log.warn(`No se cerraron las sesiones sin uso: ${e.message}`)), 60_000).unref();
  }

  onModuleDestroy(): void {
    clearInterval(this.reloj);
  }

  /** La pagina se cerro o el celular se apago: su sesion tambien se cierra aqui. */
  async cerrarInactivas(): Promise<void> {
    for (const [Id, vista] of this.vistas) {
      if (Date.now() - vista < INACTIVA_MS) continue;
      await this.cerrar({ Id }); // si falla, sigue en la lista para la siguiente vuelta
      this.vistas.delete(Id);
    }
  }

  /** Anota el intento y devuelve su Id; sin la tabla (falta 010) no anota nada. */
  async registrar(UsuarioId: number, Resultado: Resultado, Metodo: 'C' | 'G', { ip, navegador }: Origen): Promise<number | null> {
    try {
      const fila = await this.repo.save(this.repo.create({
        UsuarioId, Resultado, Metodo, Ip: ip?.slice(0, 45) ?? null, Navegador: navegador?.slice(0, 300) ?? null,
      }));
      return fila.Id;
    } catch (e) {
      if (!faltaColumna(e)) throw e;
      return null;
    }
  }

  /**
   * Un equipo, una sesion: al volver a ingresar desde el mismo navegador se cierra la que tenia.
   * Las de antes de 023 no dicen su equipo: se reconocen por el navegador. Sin 023 no hace nada.
   */
  async unaPorEquipo(Id: number, UsuarioId: number, { equipo, navegador }: Origen): Promise<void> {
    if (!equipo) return;
    try {
      await this.repo.update({ Id }, { Equipo: equipo });
      const abiertas = await this.repo.find({ select: { Id: true, Navegador: true, Equipo: true }, where: { UsuarioId, Resultado: 'INGRESO', CerradaEn: IsNull() } });
      const nombre = navegador?.slice(0, 300) ?? null;
      for (const a of abiertas) if (a.Id !== Id && (a.Equipo ? a.Equipo === equipo : a.Navegador === nombre)) await this.cerrar({ Id: a.Id });
    } catch (e) {
      if (!faltaColumna(e)) throw e;
    }
  }

  /** La sesion del token, si sigue abierta y en uso. Cada peticion la renueva. */
  async abierta(Id: number, UsuarioId: number): Promise<Acceso | null> {
    if (Date.now() - (this.vistas.get(Id) ?? Infinity) >= INACTIVA_MS) {
      await this.cerrar({ Id });
      this.vistas.delete(Id);
      return null;
    }
    const sesion = await this.repo.findOneBy({ Id, UsuarioId, Resultado: 'INGRESO', CerradaEn: IsNull() });
    if (sesion) this.vistas.set(Id, Date.now());
    return sesion;
  }

  async ubicar(Id: number, UsuarioId: number, u: UbicacionInput): Promise<void> {
    await this.repo.update({ Id, UsuarioId }, 'Motivo' in u
      ? { SinUbicacion: u.Motivo }
      : { Latitud: u.Latitud, Longitud: u.Longitud, PrecisionM: Math.round(u.PrecisionM), SinUbicacion: null });
  }

  /** Cierra una sesion o, sin Id, todas las del usuario. */
  async cerrar(donde: { Id: number } | { UsuarioId: number }): Promise<void> {
    await this.repo.update({ ...donde, Resultado: 'INGRESO', CerradaEn: IsNull() }, { CerradaEn: new Date() });
  }

  /** Las que una persona tiene abiertas, de la mas reciente a la mas antigua. Sin la tabla (falta 010) no hay. */
  async deUsuario(UsuarioId: number): Promise<Acceso[]> {
    return this.repo
      .find({ where: { UsuarioId, Resultado: 'INGRESO', CerradaEn: IsNull(), Fecha: MoreThan(new Date(Date.now() - VIGENCIA_MS)) }, order: { Id: 'DESC' } })
      .catch((e): Acceso[] => {
        if (!faltaColumna(e)) throw e;
        return [];
      });
  }

  /** Aun sirve para entrar: es un ingreso, nadie lo cerro y el token no vencio. */
  vigente(a: Acceso): boolean {
    return a.Resultado === 'INGRESO' && !a.CerradaEn && Date.now() - a.Fecha.getTime() < VIGENCIA_MS;
  }

  async eliminar(Id: number): Promise<void> {
    await this.repo.delete({ Id });
  }

  porId(Id: number): Promise<Acceso | null> {
    return this.repo.findOneBy({ Id });
  }

  /** Los ultimos 200, del mas reciente al mas antiguo. */
  listar(dias: number): Promise<Acceso[]> {
    return this.repo
      .find({ where: { Fecha: MoreThan(new Date(Date.now() - dias * 86_400_000)) }, order: { Id: 'DESC' }, take: 200 })
      .catch((e) => exigirScript(e, SCRIPT_ACCESOS));
  }

  /** Ultimo ingreso y sesiones abiertas de cada usuario. */
  async resumen(): Promise<ResumenAcceso[]> {
    const filas = await this.repo
      .createQueryBuilder('a')
      .select('a.UsuarioId', 'UsuarioId')
      .addSelect('MAX(a.Fecha)', 'Ultimo')
      .addSelect('SUM(CASE WHEN a.CerradaEn IS NULL AND a.Fecha > :desde THEN 1 ELSE 0 END)', 'Sesiones')
      .where("a.Resultado = 'INGRESO'")
      .setParameter('desde', aUtc(new Date(Date.now() - VIGENCIA_MS)))
      .groupBy('a.UsuarioId')
      .getRawMany<ResumenAcceso>();
    return filas.map((f) => ({ ...f, Ultimo: deUtc(f.Ultimo) })); // en SQL propio no pasa por la columna
  }
}
