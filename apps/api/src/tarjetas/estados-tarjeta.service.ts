import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import type { CierreLeido, EstadoTarjetaInput } from '@cf/shared';
import { exigirScript, faltaColumna } from '../common/columna';
import { Turnos } from '../common/turno';
import { EstadoTarjeta, PagoTarjeta } from './entities/estado-tarjeta.entity';
import { Tarjeta } from './entities/tarjeta.entity';

const SCRIPT = '022_estados_tarjeta.sql';

const deFila = (e: EstadoTarjeta) => ({ hasta: e.Hasta, total: e.Total, ...(e.Utilizada == null ? {} : { utilizada: e.Utilizada, descontados: JSON.parse(e.Descontados ?? '[]') as number[] }) });

/** Cierres y totales del banco por tarjeta. Sin 022 no hay ninguno y todo sigue con el dia de corte fijo. */
export async function cierresDe(estados: Repository<EstadoTarjeta>, ids: number[]): Promise<Record<number, CierreLeido[]>> {
  const filas = ids.length ? await estados.find({ where: { TarjetaId: In(ids) }, order: { Hasta: 'ASC' } }).catch((e): EstadoTarjeta[] => {
    if (faltaColumna(e)) return [];
    throw e;
  }) : [];
  const res: Record<number, CierreLeido[]> = {};
  for (const f of filas) (res[f.TarjetaId] ??= []).push(deFila(f));
  return res;
}

/** Lo leido de los estados de cuenta: en credito, lo que habia que pagar en cada cierre; en debito, el saldo que quedo ese dia. Antes vivia solo en el navegador donde se importo. */
@Injectable()
export class EstadosTarjetaService {
  private readonly turnos = new Turnos();

  constructor(
    @InjectRepository(Tarjeta) private readonly tarjetas: Repository<Tarjeta>,
    @InjectRepository(EstadoTarjeta) private readonly estados: Repository<EstadoTarjeta>,
    @InjectRepository(PagoTarjeta) private readonly pagos: Repository<PagoTarjeta>,
  ) {}

  /** `Disponible: false` si falta el script: la web sigue usando lo de su navegador. Solo salen las tarjetas que tienen algo. */
  async listar(UsuarioId: number): Promise<{ Disponible: boolean; Tarjetas: Record<number, EstadoTarjetaInput> }> {
    const ids = (await this.tarjetas.find({ where: { UsuarioId, Tipo: In(['C', 'D']) }, select: { Id: true } })).map((t) => t.Id);
    const Tarjetas: Record<number, EstadoTarjetaInput> = {};
    try {
      // Aunque no tenga tarjetas se consulta: asi se sabe si las tablas existen
      const donde = { where: { TarjetaId: In(ids.length ? ids : [0]) } };
      const [estados, pagos] = await Promise.all([this.estados.find({ ...donde, order: { Hasta: 'ASC' } }), this.pagos.find({ ...donde, order: { Fecha: 'ASC', Id: 'ASC' } })]);
      const de = (id: number) => (Tarjetas[id] ??= { cierres: [], pagos: [] });
      for (const e of estados) de(e.TarjetaId).cierres.push(deFila(e));
      for (const p of pagos) de(p.TarjetaId).pagos.push({ Fecha: p.Fecha, Monto: p.Monto });
    } catch (e) {
      if (!faltaColumna(e)) throw e;
      return { Disponible: false, Tarjetas: {} };
    }
    return { Disponible: true, Tarjetas };
  }

  /** Reemplaza lo de esa tarjeta: todo o nada */
  async guardar(UsuarioId: number, TarjetaId: number, { cierres, pagos }: EstadoTarjetaInput): Promise<{ mensaje: string }> {
    if (!(await this.tarjetas.existsBy({ Id: TarjetaId, UsuarioId, Tipo: In(['C', 'D']) }))) throw new NotFoundException('Tarjeta no encontrada');
    await this.turnos.hacer(String(TarjetaId), () => this.estados.manager.transaction(async (m) => {
      await m.delete(EstadoTarjeta, { TarjetaId });
      await m.delete(PagoTarjeta, { TarjetaId });
      if (cierres.length) await m.save(EstadoTarjeta, cierres.map((c) => m.create(EstadoTarjeta, { TarjetaId, Hasta: c.hasta, Total: c.total, Utilizada: c.utilizada ?? null, Descontados: c.utilizada == null ? null : JSON.stringify(c.descontados ?? []) })), { chunk: 200 });
      if (pagos.length) await m.save(PagoTarjeta, pagos.map((p) => m.create(PagoTarjeta, { TarjetaId, ...p })), { chunk: 200 });
    })).catch((e) => exigirScript(e, SCRIPT));
    return { mensaje: 'Estados de cuenta guardados' };
  }
}
