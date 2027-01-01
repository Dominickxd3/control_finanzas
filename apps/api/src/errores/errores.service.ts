import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { LessThan, Repository } from 'typeorm';
import { faltaColumna } from '../common/columna';
import { Limite } from '../common/limite';
import { RegistroError } from './entities/registro-error.entity';

const DIA = 86_400_000;
const MINUTO = 60_000;
const GUARDA_DIAS = 90;

/** Quita lo que pueda ser de la persona: lo que va entre comillas, correos y todo numero de tres cifras o con decimales. */
export const sinDatos = (texto: string): string =>
  texto
    .replace(/«[^»]*»/g, '«…»').replace(/"[^"]*"/g, '"…"').replace(/'[^']*'/g, "'…'")
    .replace(/[^\s@]+@[^\s@]+/g, '(correo)')
    .replace(/\d[\d.,]*\d/g, (n) => (/[.,]|\d{3}/.test(n) ? '#' : n))
    .replace(/\s+/g, ' ').trim();

/** Los errores que tuvo cada persona, para que un administrador pueda ayudarla. */
@Injectable()
export class ErroresService {
  private readonly log = new Logger('Errores');
  /** El mismo error repetido se guarda una vez cada diez minutos, y nadie puede llenar la tabla */
  private readonly repetidos = new Limite(1, 10 * MINUTO);
  private readonly porPersona = new Limite(30, 60 * MINUTO);
  private readonly limpieza = new Limite(1, DIA);

  constructor(@InjectRepository(RegistroError) private readonly repo: Repository<RegistroError>) {}

  /** Nunca falla: un problema al anotar no debe tapar el error de la persona. */
  async registrar(UsuarioId: number, { Lugar, Mensaje, Codigo = null, navegador }: { Lugar: string; Mensaje: string; Codigo?: number | null; navegador?: string }): Promise<void> {
    const mensaje = sinDatos(Mensaje).slice(0, 300) || 'Sin detalle';
    if (this.repetidos.gastar(`${UsuarioId}|${Lugar}|${mensaje}`) || this.porPersona.gastar(String(UsuarioId))) return;
    try {
      await this.repo.save(this.repo.create({ UsuarioId, Codigo, Lugar: Lugar.slice(0, 120), Mensaje: mensaje, Navegador: navegador?.slice(0, 300) ?? null }));
      if (!this.limpieza.gastar('')) await this.repo.delete({ Fecha: LessThan(new Date(Date.now() - GUARDA_DIAS * DIA)) });
    } catch (e) {
      if (!faltaColumna(e)) this.log.warn(`No se pudo anotar un error: ${(e as Error).name}`);
    }
  }

  /** Los ultimos 50. `Disponible: false` si falta el script 023. */
  async de(UsuarioId: number): Promise<{ Disponible: boolean; Errores: Omit<RegistroError, 'UsuarioId'>[] }> {
    try {
      const filas = await this.repo.find({ where: { UsuarioId }, order: { Id: 'DESC' }, take: 50 });
      return { Disponible: true, Errores: filas.map(({ UsuarioId: _, ...e }) => e) };
    } catch (e) {
      if (!faltaColumna(e)) throw e;
      return { Disponible: false, Errores: [] };
    }
  }
}
