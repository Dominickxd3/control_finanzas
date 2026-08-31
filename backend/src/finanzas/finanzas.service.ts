import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { Transaccion } from '../transacciones/entities/transaccion.entity';
import { MetaAhorro } from '../metas-ahorro/entities/meta-ahorro.entity';
import { FuenteIngreso } from './entities/fuente-ingreso.entity';
import { GastoRecurrente } from './entities/gasto-recurrente.entity';
import { Presupuesto } from './entities/presupuesto.entity';
import { Cuenta } from './entities/cuenta.entity';
import { ConfiguracionAhorro } from './entities/configuracion-ahorro.entity';

import {
  construirResumen,
  calcularAhorroPeriodo,
  calcularProgresoMeta,
  calcularFechaEstimada,
  calcularEscenariosMeta,
  simularCompra,
  type AhorroObjetivo,
  type EstadoFinanciero,
  type FuenteIngreso as FuenteIngresoDominio,
  type GastoRecurrente as GastoRecurrenteDominio,
  type NivelAlerta,
} from './domain/financial-engine';

import { CrearFuenteIngresoDto } from './dto/crear-fuente-ingreso.dto';
import { CrearGastoRecurrenteDto } from './dto/crear-gasto-recurrente.dto';
import { CrearPresupuestoDto } from './dto/crear-presupuesto.dto';
import { ConfigurarAhorroDto } from './dto/configurar-ahorro.dto';
import { SimularCompraDto } from './dto/simular-compra.dto';

/* ============================================================================
   FINANZAS SERVICE - "copiloto financiero"
   ----------------------------------------------------------------------------
   Centraliza la interpretación de los datos del usuario. NO contiene lógica
   financiera: delega en el motor puro (financial-engine.ts) para garantizar
   que frontend y backend produzcan el MISMO resultado.

   Se alimenta de:
   - Transacciones (dinero real registrado),
   - FuentesIngreso / GastosRecurrentes (proyección con periodicidad),
   - ConfiguracionAhorro (ahorro objetivo),
   - Presupuestos (para detectar ahorro sobrante),
   - MetasAhorro + AportesMeta (progreso y proyección).
============================================================================ */

interface SumaResultado {
  total: string | number | null;
}

/** Resultado de /finanzas/resumen que consume el frontend. */
export interface ResumenFinanciero {
  dineroActual: number;
  gastosPendientes: number;
  ahorroObjetivo: {
    montoBase: number;
    periodicidad: string | null;
    diario: number;
    semanal: number;
    quincenal: number;
    mensual: number;
    anual: number;
  };
  dineroDisponible: number;
  puedeGastarPorDia: number | null;
  diasHastaProximoIngreso: number | null;
  proximoIngreso: { monto: number; fecha: string; diasRestantes: number } | null;
  proyeccion: number;
  ahorroAdicional: number;
  nivel: 'SALUDABLE' | 'ATENCION' | 'RIESGO';
  mensaje: string;
  metas: {
    id: number;
    nombre: string;
    objetivo: number;
    actual: number;
    progreso: number;
    faltante: number;
    fechaEstimada: string | null;
    escenarios: { montoPeriodo: number; mesesEstimados: number | null; fechaEstimada: string | null }[];
  }[];
  alertasPorCategoria: {
    categoria: string;
    mesActual: number;
    mesAnterior: number;
    variacion: number;
    nivel: NivelAlerta;
    mensaje: string;
  }[];
  fondoEmergencia: {
    mensual: number;
    unMes: number;
    tresMeses: number;
    seisMeses: number;
  };
}

@Injectable()
export class FinanzasService {
  constructor(
    @InjectRepository(Transaccion)
    private readonly transaccionesRepository: Repository<Transaccion>,
    @InjectRepository(MetaAhorro)
    private readonly metasRepository: Repository<MetaAhorro>,
    @InjectRepository(FuenteIngreso)
    private readonly fuentesRepository: Repository<FuenteIngreso>,
    @InjectRepository(GastoRecurrente)
    private readonly gastosRepository: Repository<GastoRecurrente>,
    @InjectRepository(Presupuesto)
    private readonly presupuestosRepository: Repository<Presupuesto>,
    @InjectRepository(Cuenta)
    private readonly cuentasRepository: Repository<Cuenta>,
    @InjectRepository(ConfiguracionAhorro)
    private readonly ahorroRepository: Repository<ConfiguracionAhorro>,
  ) {}

  /* ======================================================================
     RESUMEN DEL COPILOTO
  ====================================================================== */

  async resumen(usuarioId: number): Promise<ResumenFinanciero> {
    const estado = await this.construirEstado(usuarioId);
    const r = construirResumen(estado);

    const metas = await this.metasRepository.find({ where: { UsuarioId: usuarioId } });
    const ahorroEquiv = calcularAhorroPeriodo(estado.ahorroObjetivo);
    const ahorroMensual = ahorroEquiv.mensual || null;

    const metasProyectadas = metas.map((m) => {
      const { progreso, faltante } = calcularProgresoMeta(m.MontoActual, m.MontoObjetivo);
      const { fechaEstimada } = calcularFechaEstimada(faltante, ahorroMensual, estado.hoy);
      return {
        id: m.Id,
        nombre: m.Nombre,
        objetivo: m.MontoObjetivo,
        actual: m.MontoActual,
        progreso,
        faltante,
        fechaEstimada,
        escenarios: calcularEscenariosMeta(faltante, [300, 500, 700], estado.hoy),
      };
    });

    return {
      dineroActual: r.dineroActual,
      gastosPendientes: r.gastosPendientes,
      ahorroObjetivo: ahorroEquiv,
      dineroDisponible: r.dineroDisponible,
      puedeGastarPorDia: r.puedeGastarPorDia,
      diasHastaProximoIngreso: r.diasHastaProximoIngreso,
      proximoIngreso: r.proximoIngreso,
      proyeccion: r.proyeccion,
      ahorroAdicional: r.ahorroAdicional,
      nivel: r.nivel,
      mensaje: r.mensaje,
      metas: metasProyectadas,
      alertasPorCategoria: await this.alertasPorCategoria(usuarioId),
      fondoEmergencia: await this.fondoEmergencia(usuarioId),
    };
  }

  /* ======================================================================
     SIMULADOR "¿PUEDO PERMITIRME ESTO?"
  ====================================================================== */

  async poderPermitirse(usuarioId: number, dto: SimularCompraDto) {
    const estado = await this.construirEstado(usuarioId);
    const r = construirResumen(estado);

    const resultado = simularCompra({
      disponibleActual: r.dineroDisponible,
      monto: dto.monto,
      ahorroObjetivoPeriodo: r.ahorroObjPeriodo,
      presupuestoPeriodo: estado.presupuestoPeriodo,
      gastadoPeriodo: estado.gastadoPeriodo,
    });

    return {
      ...resultado,
      dineroActual: r.dineroActual,
      proyeccion: r.proyeccion,
      // Aviso explícito de que es una simulación, no consejo financiero.
      aviso: 'Simulación basada en tus datos registrados. No es una recomendación financiera.',
    };
  }

  /* ======================================================================
     CONSTRUCCIÓN DEL ESTADO FINANCIERO (desde repositorios -> motor)
  ====================================================================== */

  private async construirEstado(usuarioId: number): Promise<EstadoFinanciero> {
    const [fuentes, gastos, presupuestos, ahorro] = await Promise.all([
      this.fuentesRepository.find({ where: { UsuarioId: usuarioId, Activo: true } }),
      this.gastosRepository.find({ where: { UsuarioId: usuarioId, Activo: true } }),
      this.presupuestosRepository.find({ where: { UsuarioId: usuarioId, Activo: true } }),
      this.ahorroRepository.find({
        where: { UsuarioId: usuarioId, Activo: true },
        order: { Id: 'DESC' },
      }),
    ]);

    const ahora = new Date();
    const saldoReal = await this.saldoReal(usuarioId);
    const gastadoPeriodo = await this.gastadoPeriodo(usuarioId, ahora);

    const presupuestoGlobal = presupuestos.find((p) => p.CategoriaId === null) ?? null;

    const ahorroObj: AhorroObjetivo | null = ahorro[0]
      ? { monto: ahorro[0].Monto, periodicidad: ahorro[0].Periodicidad }
      : null;

    return {
      hoy: ahora,
      saldoReal,
      fuentesIngreso: fuentes.map(this.fuenteADominio),
      gastosRecurrentes: gastos.map(this.gastoADominio),
      obligacionesPendientes: 0,
      ahorroObjetivo: ahorroObj,
      presupuestoPeriodo: presupuestoGlobal?.Monto ?? null,
      gastadoPeriodo,
      ahorroPromedioPeriodo: ahorroObj ? calcularAhorroPeriodo(ahorroObj).mensual : null,
    };
  }

  private fuenteADominio(f: FuenteIngreso): FuenteIngresoDominio {
    return {
      id: f.Id,
      nombre: f.Nombre,
      monto: f.Monto,
      periodicidad: f.Periodicidad,
      esFijo: f.EsFijo,
      fechaInicio: f.FechaInicio,
      fechaFin: f.FechaFin,
      diaMes: f.DiaMes,
      activo: f.Activo,
    };
  }

  private gastoADominio(g: GastoRecurrente): GastoRecurrenteDominio {
    return {
      id: g.Id,
      nombre: g.Nombre,
      monto: g.Monto,
      periodicidad: g.Periodicidad,
      fechaInicio: g.FechaInicio,
      fechaFin: g.FechaFin,
      diaMes: g.DiaMes,
      activo: g.Activo,
    };
  }

  /** Saldo real = sum(ingresos) - sum(gastos) de todas las transacciones. */
  private async saldoReal(usuarioId: number): Promise<number> {
    const suma = async (tipo: 'I' | 'G'): Promise<number> => {
      const raw = await this.transaccionesRepository
        .createQueryBuilder('t')
        .innerJoin('t.categoria', 'c')
        .select('COALESCE(SUM(t.Monto), 0)', 'total')
        .where('t.UsuarioId = :usuarioId', { usuarioId })
        .andWhere('c.Tipo = :tipo', { tipo })
        .getRawOne<SumaResultado>();
      return Number(raw?.total ?? 0);
    };
    const ingresos = await suma('I');
    const gastos = await suma('G');
    return Math.round((ingresos - gastos) * 100) / 100;
  }

  /** Gastos reales del mes en curso (referencia para "ahorro sobrante"). */
  private async gastadoPeriodo(usuarioId: number, ahora: Date): Promise<number> {
    const inicioMes = new Date(ahora.getFullYear(), ahora.getMonth(), 1);
    const finMes = new Date(ahora.getFullYear(), ahora.getMonth() + 1, 1);
    const raw = await this.transaccionesRepository
      .createQueryBuilder('t')
      .innerJoin('t.categoria', 'c')
      .select('COALESCE(SUM(t.Monto), 0)', 'total')
      .where('t.UsuarioId = :usuarioId', { usuarioId })
      .andWhere('c.Tipo = :tipo', { tipo: 'G' })
      .andWhere('t.Fecha >= :desde', { desde: inicioMes })
      .andWhere('t.Fecha < :hasta', { hasta: finMes })
      .getRawOne<SumaResultado>();
    return Number(raw?.total ?? 0);
  }

  /**
   * Gasto mensual recurrente (promedio del gasto en los últimos 3 meses).
   * Sirve de base para sugerir un fondo de emergencia.
   */
  private async gastoMensualBase(usuarioId: number, ahora: Date): Promise<number> {
    const hoy = ahora.getDate();
    const inicio = new Date(ahora.getFullYear(), ahora.getMonth() - 2, hoy);
    const fin = new Date(ahora.getFullYear(), ahora.getMonth() + 1, 1);
    const raw = await this.transaccionesRepository
      .createQueryBuilder('t')
      .innerJoin('t.categoria', 'c')
      .select('COALESCE(SUM(t.Monto), 0)', 'total')
      .where('t.UsuarioId = :usuarioId', { usuarioId })
      .andWhere('c.Tipo = :tipo', { tipo: 'G' })
      .andWhere('t.Fecha >= :desde', { desde: inicio })
      .andWhere('t.Fecha < :hasta', { hasta: fin })
      .getRawOne<SumaResultado>();
    return Math.round((Number(raw?.total ?? 0) / 3) * 100) / 100;
  }

  /**
   * FONDO DE EMERGENCIA: gastos básicos del mes y su equivalente a 1, 3 y 6 meses.
   * Solo es una referencia (sin asesoría financiera).
   */
  private async fondoEmergencia(usuarioId: number): Promise<{
    mensual: number;
    unMes: number;
    tresMeses: number;
    seisMeses: number;
  }> {
    const mensual = await this.gastoMensualBase(usuarioId, new Date());
    const unMes = Math.round(mensual * 100) / 100;
    return {
      mensual: unMes,
      unMes,
      tresMeses: Math.round(mensual * 3 * 100) / 100,
      seisMeses: Math.round(mensual * 6 * 100) / 100,
    };
  }

  /**
   * ALERTAS POR CATEGORÍA: compara el gasto de este mes contra el mes anterior.
   * Alerta (ATENCION) cuando un gasto crece >= 20% y supera un monto mínimo.
   */
  private async alertasPorCategoria(usuarioId: number): Promise<ResumenFinanciero['alertasPorCategoria']> {
    const ahora = new Date();
    const rangoMes = (offsetMes: number): [Date, Date] => {
      const desde = new Date(ahora.getFullYear(), ahora.getMonth() + offsetMes, 1);
      const hasta = new Date(ahora.getFullYear(), ahora.getMonth() + offsetMes + 1, 1);
      return [desde, hasta];
    };

    const sumaPorCategoria = async (desde: Date, hasta: Date) => {
      const rows = await this.transaccionesRepository
        .createQueryBuilder('t')
        .innerJoin('t.categoria', 'c')
        .select('c.Nombre', 'categoria')
        .addSelect('COALESCE(SUM(t.Monto), 0)', 'total')
        .where('t.UsuarioId = :usuarioId', { usuarioId })
        .andWhere('c.Tipo = :tipo', { tipo: 'G' })
        .andWhere('t.Fecha >= :desde', { desde })
        .andWhere('t.Fecha < :hasta', { hasta })
        .groupBy('c.Nombre')
        .getRawMany<{ categoria: string; total: string }>();
      return new Map(rows.map((r) => [r.categoria, Number(r.total)]));
    };

    const [desdeAnterior, hastaAnterior] = rangoMes(-1);
    const [desdeActual, hastaActual] = rangoMes(0);
    const [anterior, actual] = await Promise.all([
      sumaPorCategoria(desdeAnterior, hastaAnterior),
      sumaPorCategoria(desdeActual, hastaActual),
    ]);

    const alertas: ResumenFinanciero['alertasPorCategoria'] = [];
    for (const [categoria, mesActual] of actual) {
      const mesAnterior = anterior.get(categoria) ?? 0;
      if (mesAnterior <= 0) continue; // sin base no hay tendencia
      const variacion = Math.round(((mesActual - mesAnterior) / mesAnterior) * 1000) / 10;
      if (variacion >= 20) {
        alertas.push({
          categoria,
          mesActual: Math.round(mesActual * 100) / 100,
          mesAnterior: Math.round(mesAnterior * 100) / 100,
          variacion,
          nivel: 'ATENCION',
          mensaje: `Tu gasto en ${categoria} subió ${variacion}% respecto al mes anterior.`,
        });
      }
    }

    return alertas
      .sort((a, b) => b.variacion - a.variacion)
      .slice(0, 5);
  }

  /* ======================================================================
     CRUD: FUENTES DE INGRESO
  ====================================================================== */

  listarFuentes(usuarioId: number): Promise<FuenteIngreso[]> {
    return this.fuentesRepository.find({ where: { UsuarioId: usuarioId }, order: { Id: 'DESC' } });
  }

  crearFuente(usuarioId: number, dto: CrearFuenteIngresoDto): Promise<FuenteIngreso> {
    const fuente = this.fuentesRepository.create({
      ...dto,
      UsuarioId: usuarioId,
      FechaFin: dto.FechaFin ?? null,
      DiaMes: dto.DiaMes ?? null,
      Notas: dto.Notas ?? null,
    });
    return this.fuentesRepository.save(fuente);
  }

  async eliminarFuente(usuarioId: number, id: number): Promise<{ mensaje: string }> {
    const fuente = await this.fuentesRepository.findOne({ where: { Id: id, UsuarioId: usuarioId } });
    if (!fuente) throw new NotFoundException('Fuente de ingreso no encontrada');
    await this.fuentesRepository.remove(fuente);
    return { mensaje: 'Fuente de ingreso eliminada' };
  }

  /* ======================================================================
     CRUD: GASTOS RECURRENTES
  ====================================================================== */

  listarGastos(usuarioId: number): Promise<GastoRecurrente[]> {
    return this.gastosRepository.find({ where: { UsuarioId: usuarioId }, order: { Id: 'DESC' } });
  }

  crearGasto(usuarioId: number, dto: CrearGastoRecurrenteDto): Promise<GastoRecurrente> {
    const gasto = this.gastosRepository.create({
      ...dto,
      UsuarioId: usuarioId,
      CategoriaId: dto.CategoriaId ?? null,
      FechaFin: dto.FechaFin ?? null,
      DiaMes: dto.DiaMes ?? null,
    });
    return this.gastosRepository.save(gasto);
  }

  async eliminarGasto(usuarioId: number, id: number): Promise<{ mensaje: string }> {
    const gasto = await this.gastosRepository.findOne({ where: { Id: id, UsuarioId: usuarioId } });
    if (!gasto) throw new NotFoundException('Gasto recurrente no encontrado');
    await this.gastosRepository.remove(gasto);
    return { mensaje: 'Gasto recurrente eliminado' };
  }

  /* ======================================================================
     CRUD: PRESUPUESTOS
  ====================================================================== */

  listarPresupuestos(usuarioId: number): Promise<Presupuesto[]> {
    return this.presupuestosRepository.find({ where: { UsuarioId: usuarioId }, order: { Id: 'DESC' } });
  }

  crearPresupuesto(usuarioId: number, dto: CrearPresupuestoDto): Promise<Presupuesto> {
    const presupuesto = this.presupuestosRepository.create({
      ...dto,
      UsuarioId: usuarioId,
      CategoriaId: dto.CategoriaId ?? null,
    });
    return this.presupuestosRepository.save(presupuesto);
  }

  async eliminarPresupuesto(usuarioId: number, id: number): Promise<{ mensaje: string }> {
    const presupuesto = await this.presupuestosRepository.findOne({ where: { Id: id, UsuarioId: usuarioId } });
    if (!presupuesto) throw new NotFoundException('Presupuesto no encontrado');
    await this.presupuestosRepository.remove(presupuesto);
    return { mensaje: 'Presupuesto eliminado' };
  }

  /* ======================================================================
     CONFIGURACIÓN DE AHORRO OBJETIVO
  ====================================================================== */

  async obtenerAhorro(usuarioId: number): Promise<ConfiguracionAhorro | null> {
    return this.ahorroRepository.findOne({
      where: { UsuarioId: usuarioId, Activo: true },
      order: { Id: 'DESC' },
    });
  }

  async configurarAhorro(usuarioId: number, dto: ConfigurarAhorroDto): Promise<ConfiguracionAhorro> {
    // Desactiva configuraciones previas para conservar una única activa.
    await this.ahorroRepository.update(
      { UsuarioId: usuarioId, Activo: true },
      { Activo: false },
    );
    const config = this.ahorroRepository.create({ ...dto, UsuarioId: usuarioId, Activo: true });
    return this.ahorroRepository.save(config);
  }

  /* ======================================================================
     CUENTAS (preparado para fase posterior)
  ====================================================================== */

  listarCuentas(usuarioId: number): Promise<Cuenta[]> {
    return this.cuentasRepository.find({ where: { UsuarioId: usuarioId }, order: { Id: 'ASC' } });
  }
}