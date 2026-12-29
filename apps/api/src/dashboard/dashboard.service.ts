import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Transaccion } from '../transacciones/entities/transaccion.entity';
import { MetaAhorro } from '../metas-ahorro/entities/meta-ahorro.entity';

/* ============================================================================
   DASHBOARD SERVICE - /api/dashboard/resumen
   ----------------------------------------------------------------------------
   Arma el resumen completo de la pantalla de Inicio:
     - BalanceTotal     : ingresos - gastos (todo el historial)
     - IngresosMes / GastosMes : del mes en curso
     - UltimasTransacciones    : 5 mas recientes
     - GastosPorCategoria      : top 5 gastos del mes (grafica)
     - Metas                    : metas con progreso %
============================================================================ */

interface SumaResultado {
  total: string | number | null;
}

export interface ResumenDashboard {
  balanceTotal: number;
  ingresosMes: number;
  gastosMes: number;
  ultimasTransacciones: Transaccion[];
  gastosPorCategoria: { categoria: string; color: string | null; total: number }[];
  metas: { id: number; nombre: string; montoObjetivo: number; montoActual: number; progreso: number }[];
}

@Injectable()
export class DashboardService {
  constructor(
    @InjectRepository(Transaccion)
    private readonly transaccionesRepository: Repository<Transaccion>,
    @InjectRepository(MetaAhorro)
    private readonly metasRepository: Repository<MetaAhorro>,
  ) {}

  async resumen(usuarioId: number): Promise<ResumenDashboard> {
    const ahora = new Date();
    const inicioMes = new Date(ahora.getFullYear(), ahora.getMonth(), 1);
    const finMes = new Date(ahora.getFullYear(), ahora.getMonth() + 1, 1);

    // Suma de montos segun tipo de categoria (I = ingresa, G = resta)
    const suma = async (tipo: 'I' | 'G', desde?: Date, hasta?: Date): Promise<number> => {
      const qb = this.transaccionesRepository
        .createQueryBuilder('t')
        .innerJoin('t.categoria', 'c')
        .select('COALESCE(SUM(t.Monto), 0)', 'total')
        .where('t.UsuarioId = :usuarioId', { usuarioId })
        .andWhere('c.Tipo = :tipo', { tipo });
      if (desde) qb.andWhere('t.Fecha >= :desde', { desde });
      if (hasta) qb.andWhere('t.Fecha < :hasta', { hasta });
      return Number((await qb.getRawOne<SumaResultado>())?.total ?? 0);
    };

    const ingresos = await suma('I');
    const gastos = await suma('G');

    // Top 5 categorias mas gastadas este mes
    const gastosPorCategoriaRaw = await this.transaccionesRepository
      .createQueryBuilder('t')
      .innerJoin('t.categoria', 'c')
      .select('c.Nombre', 'categoria')
      .addSelect('c.Color', 'color')
      .addSelect('SUM(t.Monto)', 'total')
      .where('t.UsuarioId = :usuarioId', { usuarioId })
      .andWhere('c.Tipo = :tipo', { tipo: 'G' })
      .andWhere('t.Fecha >= :desde', { desde: inicioMes })
      .andWhere('t.Fecha < :hasta', { hasta: finMes })
      .groupBy('c.Nombre')
      .addGroupBy('c.Color')
      .orderBy('total', 'DESC')
      .limit(5)
      .getRawMany<{ categoria: string; color: string | null; total: string }>();

    // Ultimas 5 transacciones
    const ultimasTransacciones = await this.transaccionesRepository.find({
      where: { UsuarioId: usuarioId },
      relations: ['categoria'],
      order: { Fecha: 'DESC' },
      take: 5,
    });

    // Metas con progreso
    const metas = await this.metasRepository.find({
      where: { UsuarioId: usuarioId },
      order: { FechaLimite: 'ASC' },
    });

    return {
      balanceTotal: Math.round((ingresos - gastos) * 100) / 100,
      ingresosMes: Math.round((await suma('I', inicioMes, finMes)) * 100) / 100,
      gastosMes: Math.round((await suma('G', inicioMes, finMes)) * 100) / 100,
      ultimasTransacciones,
      gastosPorCategoria: gastosPorCategoriaRaw.map((g) => ({
        categoria: g.categoria,
        color: g.color,
        total: Number(g.total),
      })),
      metas: metas.map((m) => ({
        id: m.Id,
        nombre: m.Nombre,
        montoObjetivo: m.MontoObjetivo,
        montoActual: m.MontoActual,
        progreso: Math.min(100, Math.round((m.MontoActual / m.MontoObjetivo) * 1000) / 10),
      })),
    };
  }
}