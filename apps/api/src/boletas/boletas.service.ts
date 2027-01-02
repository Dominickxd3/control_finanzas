import { Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';
import { pagoFinal, sueldoNeto, textoIngreso, type BoletaInput, type Descuento, type TipoBoleta } from '@cf/shared';
import { Categoria } from '../categorias/entities/categoria.entity';
import { exigirScript, faltaColumna } from '../common/columna';
import { diaLocal } from '../common/fecha';
import { Turnos } from '../common/turno';
import { Transaccion } from '../transacciones/entities/transaccion.entity';
import { Boleta, BoletaExtra } from './entities/boleta.entity';

const SCRIPT = '008_boletas.sql';
const SCRIPT_INGRESO = '009_boleta_ingreso.sql';
const SCRIPT_EXTRA = '013_gratificacion_cts.sql';
const BASE = { UsuarioId: true, Mes: true, Ingresos: true, Descuentos: true } as const;

/** Categoria del ingreso y como se describe */
const INGRESO: Record<TipoBoleta, [categoria: string, texto: string]> = { M: ['Sueldo', 'Sueldo'], G: ['Gratificacion', 'Gratificación'], C: ['CTS', 'CTS'] };
const tabla = (tipo: TipoBoleta) => (tipo === 'M' ? Boleta : BoletaExtra);
const script = (tipo: TipoBoleta) => (tipo === 'M' ? SCRIPT : SCRIPT_EXTRA);
const claveDe = (UsuarioId: number, Mes: string, Tipo: TipoBoleta) => (Tipo === 'M' ? { UsuarioId, Mes } : { UsuarioId, Mes, Tipo });

/** Todas las consultas filtran por UsuarioId (aislamiento por usuario). */
@Injectable()
export class BoletasService {
  /** La misma boleta guardada desde dos ventanas creaba su ingreso dos veces */
  private readonly turnos = new Turnos();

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
    const extras = await this.repository.manager
      .find(BoletaExtra, { ...opciones, select: { ...BASE, Tipo: true, TransaccionId: true } })
      .catch((e): BoletaExtra[] => {
        if (!faltaColumna(e)) throw e;
        return []; // sin 013 solo hay mensuales
      });
    const todas = [...filas.map((b) => ({ ...b, Tipo: 'M' as TipoBoleta })), ...extras].sort((a, b) => b.Mes.localeCompare(a.Mes)); // en cada mes, primero el sueldo
    return todas.map(({ Tipo, Mes, Ingresos, Descuentos, TransaccionId }) => {
      const lista = JSON.parse(Descuentos) as Descuento[];
      return { Tipo, Mes, Ingresos, Descuentos: lista, Neto: sueldoNeto(Ingresos, lista), TransaccionId: TransaccionId ?? null };
    });
  }

  /** Ingreso creado por la boleta de ese mes (undefined: aun no se ejecuto el script 009) y los adelantos que tenia. */
  private async anteriorDe(UsuarioId: number, Mes: string, Tipo: TipoBoleta): Promise<{ ingreso: number | null | undefined; adelantos: string[] }> {
    const leer = (b: { Descuentos?: string; TransaccionId?: number | null } | null) => ({
      ingreso: b?.TransaccionId ?? null,
      adelantos: (JSON.parse(b?.Descuentos ?? '[]') as Descuento[]).flatMap((d) => (d.Adelanto ? [d.Nombre] : [])),
    });
    if (Tipo !== 'M') {
      const extra = await this.repository.manager
        .findOne(BoletaExtra, { select: { ...BASE, Tipo: true, TransaccionId: true }, where: { UsuarioId, Mes, Tipo } })
        .catch((e) => exigirScript(e, SCRIPT_EXTRA));
      return leer(extra);
    }
    try {
      return leer(await this.repository.findOne({ select: { ...BASE, TransaccionId: true }, where: { UsuarioId, Mes } }));
    } catch (e) {
      if (faltaColumna(e)) return { ingreso: undefined, adelantos: [] };
      throw e;
    }
  }

  /**
   * Una de cada tipo por mes: si ya existe, la reemplaza. Con FechaIngreso, el pago final queda registrado como
   * ingreso en la categoria de su tipo (uno solo, que se corrige junto con la boleta); sin ella, se retira.
   * Cada adelanto con Fecha es otro ingreso, aparte, que se reconoce por su descripcion.
   */
  guardar(UsuarioId: number, dto: BoletaInput): Promise<{ mensaje: string; pendiente?: boolean }> {
    return this.turnos.hacer(String(UsuarioId), () => this.guardarUna(UsuarioId, dto));
  }

  private async guardarUna(UsuarioId: number, { Tipo = 'M', Mes, Ingresos, Descuentos, FechaIngreso }: BoletaInput): Promise<{ mensaje: string; pendiente?: boolean }> {
    const clave = claveDe(UsuarioId, Mes, Tipo);
    const Tabla = tabla(Tipo);
    const datos = { Ingresos, Descuentos: JSON.stringify(Descuentos.map(({ Fecha: _, ...d }) => d)) };
    const { ingreso: anterior, adelantos } = await this.anteriorDe(UsuarioId, Mes, Tipo);
    // Dos lineas con el mismo nombre son un solo deposito
    const pagados = new Map<string, { Monto: number; Fecha: Date }>();
    for (const { Nombre, Monto, Fecha } of Tipo === 'M' ? Descuentos : []) {
      if (Fecha) pagados.set(Nombre, { Monto: Math.round(((pagados.get(Nombre)?.Monto ?? 0) + Monto) * 100) / 100, Fecha: diaLocal(Fecha) });
    }
    await this.repository.manager
      .transaction(async (m) => {
        const { affected } = await m.update(Tabla, clave, datos);
        if (!affected) await m.insert(Tabla, { ...clave, ...datos });
        if (FechaIngreso && anterior !== undefined) {
          const TransaccionId = await this.registrar(m, UsuarioId, anterior, Tipo, Mes, pagoFinal(Ingresos, Descuentos), diaLocal(FechaIngreso));
          if (TransaccionId !== anterior) await m.update(Tabla, clave, { TransaccionId });
        } else if (anterior) {
          await m.delete(Transaccion, { Id: anterior, UsuarioId });
        }
        for (const Nombre of adelantos) if (!pagados.has(Nombre)) await m.delete(Transaccion, { UsuarioId, Descripcion: textoIngreso(Nombre, Mes) });
        for (const [Nombre, pago] of pagados) {
          const Descripcion = textoIngreso(Nombre, Mes);
          const { affected: corregido } = await m.update(Transaccion, { UsuarioId, Descripcion }, pago);
          if (!corregido) await this.crearIngreso(m, UsuarioId, 'Sueldo', { ...pago, Descripcion });
        }
      })
      .catch((e) => exigirScript(e, script(Tipo)));
    // Sin el script 009 la boleta se guarda igual (el plan ya la usa) y se avisa que falta el ingreso
    return { mensaje: 'Boleta guardada', ...(FechaIngreso && anterior === undefined ? { pendiente: true } : {}) };
  }

  private async registrar(m: EntityManager, UsuarioId: number, anterior: number | null | undefined, Tipo: TipoBoleta, Mes: string, Monto: number, Fecha: Date): Promise<number> {
    if (anterior) {
      const { affected } = await m.update(Transaccion, { Id: anterior, UsuarioId }, { Monto, Fecha });
      if (affected) return anterior;
    }
    const [Nombre, texto] = INGRESO[Tipo];
    return this.crearIngreso(m, UsuarioId, Nombre, { Monto, Fecha, Descripcion: textoIngreso(texto, Mes) });
  }

  private async crearIngreso(m: EntityManager, UsuarioId: number, Nombre: string, datos: { Monto: number; Fecha: Date; Descripcion: string }): Promise<number> {
    const categoria = await m.findOneBy(Categoria, { Nombre, Tipo: 'I' });
    if (!categoria) throw new UnprocessableEntityException(`No existe la categoría de ingreso "${Nombre}"`);
    const nueva = m.create(Transaccion, { UsuarioId, CategoriaId: categoria.Id, ...datos });
    return (await m.save(Transaccion, nueva)).Id;
  }

  /** Quita la boleta y los ingresos que ella creo. */
  eliminar(UsuarioId: number, Mes: string, Tipo: TipoBoleta = 'M'): Promise<{ mensaje: string }> {
    return this.turnos.hacer(String(UsuarioId), () => this.eliminarUna(UsuarioId, Mes, Tipo));
  }

  private async eliminarUna(UsuarioId: number, Mes: string, Tipo: TipoBoleta): Promise<{ mensaje: string }> {
    const { ingreso, adelantos } = await this.anteriorDe(UsuarioId, Mes, Tipo);
    await this.repository.manager.transaction(async (m) => {
      const { affected } = await m.delete(tabla(Tipo), claveDe(UsuarioId, Mes, Tipo));
      if (!affected) throw new NotFoundException('Boleta no encontrada');
      if (ingreso) await m.delete(Transaccion, { Id: ingreso, UsuarioId });
      if (Tipo === 'M') for (const Nombre of adelantos) await m.delete(Transaccion, { UsuarioId, Descripcion: textoIngreso(Nombre, Mes) });
    });
    return { mensaje: 'Boleta eliminada' };
  }
}
