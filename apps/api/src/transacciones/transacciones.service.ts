import { createHash } from 'node:crypto';
import { BadRequestException, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, IsNull, Not, Repository, type EntityManager } from 'typeorm';
import type { FiltrosTransaccion, ClasificarInput, ImportarInput, MoverInput, TransaccionInput } from '@cf/shared';
import { exigirScript, faltaColumna, faltaScript, tieneDependientes } from '../common/columna';
import { Categoria } from '../categorias/entities/categoria.entity';
import { Tarjeta } from '../tarjetas/entities/tarjeta.entity';
import { diaLocal } from '../common/fecha';
import { Turnos } from '../common/turno';
import { Transaccion } from './entities/transaccion.entity';

/* ============================================================================
   TRANSACCIONES SERVICE
   ----------------------------------------------------------------------------
   TODAS las consultas filtran por UsuarioId: un usuario jamas puede ver o
   tocar transacciones de otro (aislamiento por usuario).
============================================================================ */

const SCRIPT = '007_neto_y_tarjeta.sql';
const SCRIPT_MOTIVO = '017_motivo.sql';
const SCRIPT_HORA = '018_hora.sql';
const SCRIPT_DEVOLUCION = '014_devoluciones.sql';

/** Una regla de la base (547) no deja guardar la devolucion: falta el 014. */
function exigirDevoluciones(e: unknown, devolucion: boolean): never {
  if (devolucion && tieneDependientes(e)) throw faltaScript(SCRIPT_DEVOLUCION);
  return exigirScript(e, SCRIPT);
}

/** El mismo envio repetido en este tiempo es un doble toque, otra ventana o un reintento de la red */
const REPETIDO = 30_000;

@Injectable()
export class TransaccionesService {
  private readonly turnos = new Turnos();
  /** Lo que se acaba de importar: que se envio y que filas quedaron */
  private readonly importados = new Map<string, { hasta: number; Ids: number[] }>();

  constructor(
    @InjectRepository(Transaccion)
    private readonly transaccionesRepository: Repository<Transaccion>,
    @InjectRepository(Tarjeta)
    private readonly tarjetasRepository: Repository<Tarjeta>,
  ) {}

  /** Listado con filtros opcionales y la categoria incluida. */
  async listar(usuarioId: number, filtros: FiltrosTransaccion): Promise<Transaccion[]> {
    const qb = this.transaccionesRepository
      .createQueryBuilder('t')
      .innerJoinAndSelect('t.categoria', 'c')
      .where('t.UsuarioId = :usuarioId', { usuarioId });

    if (filtros.tipo) qb.andWhere('c.Tipo = :tipo', { tipo: filtros.tipo });
    if (filtros.categoriaId) qb.andWhere('t.CategoriaId = :categoriaId', { categoriaId: filtros.categoriaId });
    if (filtros.desde) qb.andWhere('t.Fecha >= :desde', { desde: filtros.desde });
    if (filtros.hasta) qb.andWhere('t.Fecha <= :hasta', { hasta: filtros.hasta });

    qb.orderBy('t.Fecha', 'DESC');
    // Si falta un script se listan igual, sin su columna: 018 la hora, 017 el motivo, 007 la tarjeta
    for (const columnas of [['t.TarjetaId', 't.Motivo', 't.Hora'], ['t.TarjetaId', 't.Motivo'], ['t.TarjetaId']]) {
      try {
        return await qb.clone().addSelect(columnas).getMany();
      } catch (e) {
        if (!faltaColumna(e)) throw e;
      }
    }
    return qb.getMany();
  }

  /** La tarjeta debe ser del mismo usuario. */
  private async exigirTarjeta(usuarioId: number, id: number): Promise<void> {
    if (!(await this.tarjetasRepository.existsBy({ Id: id, UsuarioId: usuarioId }))) {
      throw new NotFoundException('Tarjeta no encontrada');
    }
  }

  /** Devuelve una transaccion SOLO si pertenece al usuario. */
  private async obtenerDelUsuario(usuarioId: number, id: number): Promise<Transaccion> {
    const transaccion = await this.transaccionesRepository.findOne({
      where: { Id: id, UsuarioId: usuarioId },
      relations: ['categoria'],
    });
    if (!transaccion) {
      throw new NotFoundException('Transaccion no encontrada');
    }
    return transaccion;
  }

  obtener(usuarioId: number, id: number): Promise<Transaccion> {
    return this.obtenerDelUsuario(usuarioId, id);
  }

  async crear(usuarioId: number, { Hora, ...dto }: TransaccionInput): Promise<Transaccion> {
    const guardada = await this.guardar(usuarioId, dto);
    if (Hora) await this.anotarHoras(usuarioId, [{ Id: guardada.Id, Hora }]);
    return guardada;
  }

  private async guardar(usuarioId: number, { TarjetaId, Motivo, ...dto }: TransaccionInput): Promise<Transaccion> {
    if (TarjetaId) await this.exigirTarjeta(usuarioId, TarjetaId);
    const transaccion = this.transaccionesRepository.create({
      ...dto,
      UsuarioId: usuarioId,
      Fecha: diaLocal(dto.Fecha),
      Descripcion: dto.Descripcion || null,
    });
    if (!TarjetaId && !Motivo) return this.transaccionesRepository.save(transaccion);
    // Todo o nada: si la tarjeta o el motivo no se pueden anotar, el gasto tampoco se guarda
    return this.transaccionesRepository.manager
      .transaction(async (m) => {
        const guardada = await m.save(Transaccion, transaccion);
        await m.update(Transaccion, { Id: guardada.Id, UsuarioId: usuarioId }, { ...(TarjetaId ? { TarjetaId } : {}), ...(Motivo ? { Motivo } : {}) });
        return guardada;
      })
      .catch((e) => exigirScript(e, Motivo ? SCRIPT_MOTIVO : SCRIPT));
  }

  /** Guarda todo lo elegido del estado de cuenta (gastos, ingresos y devoluciones) o nada. */
  importar(usuarioId: number, dto: ImportarInput): Promise<{ guardados: number; Ids: number[] }> {
    return this.turnos.hacer(String(usuarioId), async () => {
      const ahora = Date.now();
      for (const [k, v] of this.importados) if (v.hasta < ahora) this.importados.delete(k);
      const clave = `${usuarioId}:${createHash('sha256').update(JSON.stringify(dto)).digest('base64')}`;
      const previo = this.importados.get(clave);
      // Si ya los retiro o elimino, los quiere de nuevo
      if (previo && (await this.transaccionesRepository.countBy({ Id: In(previo.Ids), UsuarioId: usuarioId })) === previo.Ids.length) return { guardados: previo.Ids.length, Ids: previo.Ids };
      const hecho = await this.importarLote(usuarioId, dto);
      this.importados.set(clave, { hasta: Date.now() + REPETIDO, Ids: hecho.Ids });
      return hecho;
    });
  }

  private async importarLote(usuarioId: number, { TarjetaId, Movimientos }: ImportarInput): Promise<{ guardados: number; Ids: number[] }> {
    const medio = (d: { TarjetaId?: number | null }) => d.TarjetaId ?? TarjetaId;
    const ids = [...new Set(Movimientos.map(medio))];
    const medios = await this.tarjetasRepository.find({ where: { Id: In(ids), UsuarioId: usuarioId }, select: { Id: true, Tipo: true } });
    if (medios.length !== ids.length) throw new NotFoundException('Tarjeta no encontrada');
    const Ids = await this.transaccionesRepository.manager
      .transaction(async (m) => {
        const categorias = await m.find(Categoria, { where: { Id: In([...new Set(Movimientos.map((d) => d.CategoriaId))]) }, select: { Id: true, Tipo: true } });
        const ingresos = new Set(categorias.filter((c) => c.Tipo === 'I').map((c) => c.Id));
        if (Movimientos.some((d) => d.Monto < 0 && ingresos.has(d.CategoriaId))) throw new BadRequestException('Una devolucion necesita una categoria de gasto');
        const filas = Movimientos.map(({ TarjetaId: _t, Hora: _h, ...d }) =>
          this.transaccionesRepository.create({ ...d, UsuarioId: usuarioId, Fecha: diaLocal(d.Fecha), Descripcion: d.Descripcion || null }),
        );
        const guardadas = await m.save(Transaccion, filas, { chunk: 200 }); // SQL Server admite 2100 parametros por consulta
        for (const { Id, Tipo } of medios) {
          const suyos = Movimientos.flatMap((d, i) => (medio(d) === Id ? [i] : []));
          await m.update(Transaccion, { Id: In(suyos.map((i) => guardadas[i].Id)), UsuarioId: usuarioId }, { TarjetaId: Id });
          // El saldo anotado ya incluia estos movimientos pasados: se compensa para que no cambie. Un ingreso no lo toca
          if (Tipo === 'B') {
            const total = Math.round(suyos.reduce((s, i) => s + (ingresos.has(Movimientos[i].CategoriaId) ? 0 : Movimientos[i].Monto), 0) * 100) / 100;
            if (total) await m.increment(Tarjeta, { Id, UsuarioId: usuarioId, Fondos: Not(IsNull()) }, 'Fondos', total);
          }
        }
        return guardadas.map((g) => g.Id);
      })
      .catch((e) => exigirDevoluciones(e, Movimientos.some((d) => d.Monto < 0)));
    await this.anotarHoras(usuarioId, Movimientos.flatMap(({ Hora }, i) => (Hora ? [{ Id: Ids[i], Hora }] : [])));
    return { guardados: Movimientos.length, Ids };
  }

  /** Solo completa la que falta. Sin 018_hora.sql no hace nada: lo demas ya quedo guardado. */
  async anotarHoras(usuarioId: number, horas: { Id: number; Hora: string }[]): Promise<{ anotadas: number }> {
    const porHora = new Map<string, number[]>();
    for (const { Id, Hora } of horas) porHora.set(Hora, [...(porHora.get(Hora) ?? []), Id]);
    let anotadas = 0;
    try {
      for (const [Hora, ids] of porHora) {
        const { affected } = await this.transaccionesRepository.update({ Id: In(ids), UsuarioId: usuarioId, Hora: IsNull() }, { Hora });
        anotadas += affected ?? 0;
      }
    } catch (e) {
      if (!faltaColumna(e)) throw e;
    }
    return { anotadas };
  }

  /** Deshace una importacion: elimina todos o ninguno. */
  async retirar(usuarioId: number, Ids: number[]): Promise<{ retirados: number }> {
    const retirados = await this.transaccionesRepository.manager
      .transaction(async (m) => {
        const suyos = await m.find(Transaccion, { where: { Id: In(Ids), UsuarioId: usuarioId }, relations: ['categoria'], select: { Id: true, Monto: true, TarjetaId: true, categoria: { Id: true, Tipo: true } } });
        if (!suyos.length) return 0;
        await this.compensarFondos(m, usuarioId, suyos);
        await m.delete(Transaccion, { Id: In(suyos.map((t) => t.Id)), UsuarioId: usuarioId });
        return suyos.length;
      })
      .catch((e) => exigirScript(e, SCRIPT));
    return { retirados };
  }

  /** Pone la misma categoria de gasto a varios. El motivo solo llega a los que no tenian. */
  async clasificar(usuarioId: number, { Ids, CategoriaId, Motivo }: ClasificarInput): Promise<{ clasificados: number }> {
    const clasificados = await this.transaccionesRepository.manager
      .transaction(async (m) => {
        if ((await m.findOneBy(Categoria, { Id: CategoriaId }))?.Tipo !== 'G') throw new BadRequestException('Elija una categoria de gasto');
        const suyos = await m.find(Transaccion, { where: { Id: In(Ids), UsuarioId: usuarioId, categoria: { Tipo: 'G' } }, relations: ['categoria'], select: { Id: true, categoria: { Id: true } } });
        if (!suyos.length) return 0;
        const donde = { Id: In(suyos.map((t) => t.Id)), UsuarioId: usuarioId };
        await m.update(Transaccion, donde, { CategoriaId });
        if (Motivo) await m.update(Transaccion, { ...donde, Motivo: IsNull() }, { Motivo });
        return suyos.length;
      })
      .catch((e) => exigirScript(e, SCRIPT_MOTIVO));
    return { clasificados };
  }

  /** Pasa a una tarjeta lo que se importo en otra. Conserva categorias y montos. */
  async mover(usuarioId: number, { Ids, TarjetaId }: MoverInput): Promise<{ movidos: number }> {
    if (!(await this.tarjetasRepository.existsBy({ Id: TarjetaId, UsuarioId: usuarioId, Tipo: In(['C', 'D']) }))) {
      throw new NotFoundException('Tarjeta no encontrada');
    }
    const movidos = await this.transaccionesRepository.manager
      .transaction(async (m) => {
        const suyos = await m.find(Transaccion, { where: { Id: In(Ids), UsuarioId: usuarioId }, relations: ['categoria'], select: { Id: true, Monto: true, TarjetaId: true, categoria: { Id: true, Tipo: true } } });
        if (!suyos.length) return 0;
        await this.compensarFondos(m, usuarioId, suyos);
        await m.update(Transaccion, { Id: In(suyos.map((t) => t.Id)), UsuarioId: usuarioId }, { TarjetaId });
        return suyos.length;
      })
      .catch((e) => exigirScript(e, SCRIPT));
    return { movidos };
  }

  /** Al importar en una billetera con saldo anotado se le sumo el gasto; al sacarlo se le resta, y su saldo no cambia. */
  private async compensarFondos(m: EntityManager, usuarioId: number, gastos: Transaccion[]): Promise<void> {
    const totales = new Map<number, number>();
    for (const g of gastos) if (g.TarjetaId && g.categoria?.Tipo !== 'I') totales.set(g.TarjetaId, (totales.get(g.TarjetaId) ?? 0) + g.Monto);
    if (!totales.size) return;
    const billeteras = await m.find(Tarjeta, { where: { Id: In([...totales.keys()]), UsuarioId: usuarioId, Tipo: 'B' }, select: { Id: true } });
    for (const { Id } of billeteras) {
      await m.decrement(Tarjeta, { Id, UsuarioId: usuarioId, Fondos: Not(IsNull()) }, 'Fondos', Math.round(totales.get(Id)! * 100) / 100);
    }
  }

  async actualizar(usuarioId: number, id: number, dto: Partial<TransaccionInput>) {
    const actual = await this.obtenerDelUsuario(usuarioId, id);
    const devolucion = (dto.Monto ?? actual.Monto) < 0;
    if (devolucion && dto.CategoriaId && dto.CategoriaId !== actual.CategoriaId) {
      const categoria = await this.transaccionesRepository.manager.findOneBy(Categoria, { Id: dto.CategoriaId });
      if (categoria?.Tipo === 'I') throw new BadRequestException('Una devolucion necesita una categoria de gasto');
    } else if (devolucion && actual.categoria?.Tipo === 'I') {
      throw new BadRequestException('Una devolucion necesita una categoria de gasto');
    }
    if (dto.TarjetaId) await this.exigirTarjeta(usuarioId, dto.TarjetaId);
    await this.transaccionesRepository.update(
      { Id: id, UsuarioId: usuarioId },
      {
        ...dto,
        ...(dto.Fecha ? { Fecha: diaLocal(dto.Fecha) } : {}),
        // "" borra la descripcion
        ...(dto.Descripcion !== undefined ? { Descripcion: dto.Descripcion || null } : {}),
        ...(dto.Motivo !== undefined ? { Motivo: dto.Motivo || null } : {}),
        ...(dto.Hora !== undefined ? { Hora: dto.Hora || null } : {}),
      },
    ).catch((e) => (dto.Hora !== undefined && faltaColumna(e) && /'Hora'/.test(String(e?.message)) ? exigirScript(e, SCRIPT_HORA) : dto.Motivo !== undefined && faltaColumna(e) ? exigirScript(e, SCRIPT_MOTIVO) : exigirDevoluciones(e, devolucion)));
    return this.obtenerDelUsuario(usuarioId, id);
  }

  async eliminar(usuarioId: number, id: number): Promise<{ mensaje: string }> {
    const transaccion = await this.obtenerDelUsuario(usuarioId, id);
    await this.transaccionesRepository.remove(transaccion);
    return { mensaje: 'Transaccion eliminada' };
  }
}