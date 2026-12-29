import { Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';
import { sueldoNeto, type BoletaInput, type Descuento } from '@cf/shared';
import { Categoria } from '../categorias/entities/categoria.entity';
import { exigirScript, faltaColumna } from '../common/columna';
import { diaLocal } from '../common/fecha';
import { Transaccion } from '../transacciones/entities/transaccion.entity';
import { Boleta } from './entities/boleta.entity';

const SCRIPT = '008_boletas.sql';
const SCRIPT_INGRESO = '009_boleta_ingreso.sql';
const BASE = { UsuarioId: true, Mes: true, Ingresos: true, Descuentos: true } as const;

/** Todas las consultas filtran por UsuarioId (aislamiento por usuario). */
@Injectable()
export class BoletasService {
  constructor(@InjectRepository(Boleta) private readonly repository: Repository<Boleta>) {}

  async listar(UsuarioId: number) {
    const opciones = { where: { UsuarioId }, order: { Mes: 'DESC' } } as const;
    const filas = await this.repository
      .find({ ...opciones, select: { ...BASE, TransaccionId: true } })
      .catch((e) => {
        if (!faltaColumna(e)) throw e;
        return this.repository.find(opciones); // sin 009 se listan igual
      })
      .catch((e) => exigirScript(e, SCRIPT));
    return filas.map(({ Mes, Ingresos, Descuentos, TransaccionId }) => {
      const lista = JSON.parse(Descuentos) as Descuento[];
      return { Mes, Ingresos, Descuentos: lista, Neto: sueldoNeto(Ingresos, lista), TransaccionId: TransaccionId ?? null };
    });
  }

  /** Ingreso creado por la boleta de ese mes. undefined: aun no se ejecuto el script 009. */
  private async ingresoDe(UsuarioId: number, Mes: string): Promise<number | null | undefined> {
    try {
      const fila = await this.repository.findOne({ select: { ...BASE, TransaccionId: true }, where: { UsuarioId, Mes } });
      return fila?.TransaccionId ?? null;
    } catch (e) {
      if (faltaColumna(e)) return undefined;
      throw e;
    }
  }

  /**
   * Una por mes: si ya existe, la reemplaza. Con FechaIngreso, el neto queda registrado como
   * ingreso de Sueldo (uno solo, que se corrige junto con la boleta); sin ella, se retira.
   */
  async guardar(UsuarioId: number, { Mes, Ingresos, Descuentos, FechaIngreso }: BoletaInput): Promise<{ mensaje: string; pendiente?: string }> {
    const clave = { UsuarioId, Mes };
    const datos = { Ingresos, Descuentos: JSON.stringify(Descuentos) };
    const anterior = await this.ingresoDe(UsuarioId, Mes);
    await this.repository.manager
      .transaction(async (m) => {
        const { affected } = await m.update(Boleta, clave, datos);
        if (!affected) await m.insert(Boleta, { ...clave, ...datos });
        if (FechaIngreso && anterior !== undefined) {
          const TransaccionId = await this.registrar(m, UsuarioId, anterior, Mes, sueldoNeto(Ingresos, Descuentos), diaLocal(FechaIngreso));
          if (TransaccionId !== anterior) await m.update(Boleta, clave, { TransaccionId });
        } else if (anterior) {
          await m.delete(Transaccion, { Id: anterior, UsuarioId });
        }
      })
      .catch((e) => exigirScript(e, SCRIPT));
    // Sin el script 009 la boleta se guarda igual (el plan ya la usa) y se avisa que falta el ingreso
    return { mensaje: 'Boleta guardada', ...(FechaIngreso && anterior === undefined ? { pendiente: SCRIPT_INGRESO } : {}) };
  }

  private async registrar(m: EntityManager, UsuarioId: number, anterior: number | null | undefined, Mes: string, Monto: number, Fecha: Date): Promise<number> {
    if (anterior) {
      const { affected } = await m.update(Transaccion, { Id: anterior, UsuarioId }, { Monto, Fecha });
      if (affected) return anterior;
    }
    const categoria = await m.findOneBy(Categoria, { Nombre: 'Sueldo', Tipo: 'I' });
    if (!categoria) throw new UnprocessableEntityException('No existe la categoría de ingreso "Sueldo"');
    const nueva = m.create(Transaccion, { UsuarioId, CategoriaId: categoria.Id, Monto, Fecha, Descripcion: `Sueldo según boleta ${Mes.slice(5)}/${Mes.slice(0, 4)}` });
    return (await m.save(Transaccion, nueva)).Id;
  }

  /** Quita la boleta y el ingreso que ella creo. */
  async eliminar(UsuarioId: number, Mes: string): Promise<{ mensaje: string }> {
    const ingreso = await this.ingresoDe(UsuarioId, Mes);
    await this.repository.manager.transaction(async (m) => {
      const { affected } = await m.delete(Boleta, { UsuarioId, Mes });
      if (!affected) throw new NotFoundException('Boleta no encontrada');
      if (ingreso) await m.delete(Transaccion, { Id: ingreso, UsuarioId });
    });
    return { mensaje: 'Boleta eliminada' };
  }
}
