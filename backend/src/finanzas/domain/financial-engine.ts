/* ============================================================================
   MOTOR FINANCIERO (LÓGICA DE DOMINIO PURA)
   ----------------------------------------------------------------------------
   Única fuente de verdad de los cálculos financieros del "copiloto". No toca
   TypeORM, la red ni el framework: son funciones puras, tipadas y null-safe.

   REGLAS DE ORO (especificación de producto):
   - NUNCA asumir que el usuario cobra mensualmente -> todo se calcula según la
     periodicidad real de cada fuente de ingreso.
   - Separar SIEMPRE: REAL (ya recibido/gastado) vs PROYECTADO (esperado) vs
     PRESUPUESTADO (plan).
   - El dinero futuro NUNCA se presenta como disponible.
   - Precisión monetaria: se opera en centavos (enteros) para evitar errores de
     punto flotante; todas las salidas se redondean a 2 decimales.

   Modela las funciones conceptuales del producto:
     calcularDineroActual, calcularDineroDisponible, calcularPuedeGastarPorDia,
     calcularProyeccion, calcularAhorroPeriodo, calcularAhorroAdicional,
     calcularProgresoMeta, calcularFechaEstimadaMeta, calcularProximoIngreso...
============================================================================ */

/* ----------------------------------------------------------------------------
   TIPOS DE DOMINIO
---------------------------------------------------------------------------- */

/** Periodicidad de un ingreso o gasto recurrente. */
export type Periodicidad =
  | 'DIARIO'
  | 'SEMANAL'
  | 'QUINCENAL'
  | 'MENSUAL'
  | 'ANUAL'
  | 'UNICO'
  | 'IRREGULAR';

/** Nivel de alerta inteligente. */
export type NivelAlerta = 'SALUDABLE' | 'ATENCION' | 'RIESGO';

/** Fuente de ingreso configurada por el usuario (no una transacción). */
export interface FuenteIngreso {
  id: number;
  nombre: string;
  /** Monto por período. 0 si es variable/irregular (se registra manual). */
  monto: number;
  periodicidad: Periodicidad;
  /** true = fijo (importe conocido). false = variable/estimado. */
  esFijo: boolean;
  /** Fecha ISO del primer cobro (ancla para calcular la próxima). */
  fechaInicio: string;
  /** Fecha ISO final opcional (sin valor = sin fecha de término). */
  fechaFin?: string | null;
  /** Día del mes para MENSUAL/QUINCENAL (1..31). null = usar día de fechaInicio. */
  diaMes?: number | null;
  activo: boolean;
}

/** Gasto recurrente (obligación futura, no una transacción real). */
export interface GastoRecurrente {
  id: number;
  nombre: string;
  monto: number;
  periodicidad: Periodicidad;
  fechaInicio: string;
  fechaFin?: string | null;
  diaMes?: number | null;
  activo: boolean;
}

/** Configuración de ahorro objetivo (monto + periodicidad). */
export interface AhorroObjetivo {
  monto: number;
  periodicidad: Exclude<Periodicidad, 'UNICO' | 'IRREGULAR'>;
}

/** Estado financiero agregado que alimenta al motor. */
export interface EstadoFinanciero {
  /** Fecha base de los cálculos ("hoy"). */
  hoy: Date;
  /** Dinero REAL neto ya registrado (ingresos reales - gastos reales). */
  saldoReal: number;
  /** Fuentes de ingreso configuradas. */
  fuentesIngreso: FuenteIngreso[];
  /** Gastos recurrentes configurados. */
  gastosRecurrentes: GastoRecurrente[];
  /** Obligaciones ya comprometidas (gastos pendientes) antes del próximo ingreso. */
  obligacionesPendientes: number;
  /** Ahorro objetivo configurado (opcional). */
  ahorroObjetivo?: AhorroObjetivo | null;
  /** Presupuesto del período (opcional). */
  presupuestoPeriodo?: number | null;
  /** Gasto real del período (para detectar ahorro sobrante). */
  gastadoPeriodo?: number | null;
  /** Ahorro promedio por período (para proyectar fechas de metas). */
  ahorroPromedioPeriodo?: number | null;
}

/** Próximo ingreso calculado. */
export interface ProximoIngreso {
  monto: number;
  fecha: string;
  diasRestantes: number;
}

/** Resultado de las metas. */
export interface ResultadoMeta {
  objetivo: number;
  actual: number;
  progreso: number; // 0..100
  faltante: number; // >= 0
}

/** Escenario de ritmo de ahorro para una meta. */
export interface EscenarioMeta {
  montoPeriodo: number;
  mesesEstimados: number | null;
  fechaEstimada: string | null;
}

/** Resultado del simulador "¿puedo permitirme esto?". */
export interface ResultadoSimulacion {
  disponibleActual: number;
  disponibleDespues: number;
  impactoPresupuesto: number | null; // % del presupuesto consumido por la compra
  impactoAhorro: number | null; // ahorro que dejaría de lograrse (0 si no hay meta)
  nivel: NivelAlerta;
  mensaje: string;
}

/* ----------------------------------------------------------------------------
   UTILIDADES INTERNAS (fechas y dinero en centavos)
---------------------------------------------------------------------------- */

const MS_DIA = 86_400_000;

/** Redondea a 2 decimales de forma estable. */
function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/** Convierte un monto en número a centavos enteros. */
function toCents(value: number): number {
  return Math.round(value * 100);
}

/** Suma una lista de montos con precisión de centavos. */
function sumMoney(values: number[]): number {
  const totalCents = values.reduce((acc, v) => acc + toCents(v), 0);
  return round2(totalCents / 100);
}

/** Resta con precisión de centavos: a - b. */
function subMoney(a: number, b: number): number {
  return round2((toCents(a) - toCents(b)) / 100);
}

/** Parsea una fecha ISO sin que falle (null-safe). */
function parseDate(value: string | Date | null | undefined): Date | null {
  if (value == null) return null;
  const d = value instanceof Date ? value : new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** Normaliza a medianoche en hora local (evita artefactos DST). */
function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

function addDays(d: Date, n: number): Date {
  const r = new Date(d);
  r.setDate(r.getDate() + n);
  return r;
}

function addMonths(d: Date, n: number): Date {
  const r = new Date(d);
  const day = r.getDate();
  r.setDate(1);
  r.setMonth(r.getMonth() + n);
  const last = new Date(r.getFullYear(), r.getMonth() + 1, 0).getDate();
  r.setDate(Math.min(day, last));
  return r;
}

/** Avanza una fecha según la periodicidad (paso discreto). */
function stepDate(d: Date, periodicidad: Periodicidad): Date {
  switch (periodicidad) {
    case 'DIARIO':
      return addDays(d, 1);
    case 'SEMANAL':
      return addDays(d, 7);
    case 'QUINCENAL':
      return addDays(d, 14);
    case 'MENSUAL':
      return addMonths(d, 1);
    case 'ANUAL':
      return addMonths(d, 12);
    default:
      return d;
  }
}

/** Días entre dos fechas (redondeo a entero, mínimo 0). */
function daysBetween(from: Date, to: Date): number {
  const a = startOfDay(from).getTime();
  const b = startOfDay(to).getTime();
  return Math.max(0, Math.round((b - a) / MS_DIA));
}

/** Ajusta el día del mes de una fecha a `diaMes` (clamp al último día). */
function setDayOfMonth(d: Date, diaMes: number): Date {
  const y = d.getFullYear();
  const m = d.getMonth();
  const last = new Date(y, m + 1, 0).getDate();
  const target = Math.min(Math.max(1, diaMes), last);
  return new Date(y, m, target);
}

/** Convierte días a meses aproximados (para mensajes humanos). */
function daysToMonths(days: number): number {
  return Math.round((days / 30.44) * 100) / 100;
}

/* ----------------------------------------------------------------------------
   CÁLCULOS ATÓMICOS (funciones puras del motor)
---------------------------------------------------------------------------- */

/**
 * Próximo ingreso de una fuente, estrictamente posterior a `hoy`.
 * Devuelve null si la fuente es irregular, ya venció, o no es determinable.
 */
export function calcularProximoIngreso(
  fuente: FuenteIngreso,
  hoy: Date,
): ProximoIngreso | null {
  if (!fuente.activo) return null;
  if (fuente.periodicidad === 'IRREGULAR') return null;

  const inicio = parseDate(fuente.fechaInicio);
  if (!inicio) return null;
  const fin = parseDate(fuente.fechaFin ?? null);
  const base = startOfDay(hoy);

  // Ingreso único: se espera solo si su fecha aún no ocurrió.
  if (fuente.periodicidad === 'UNICO') {
    const d = startOfDay(inicio);
    if (d.getTime() <= base.getTime()) return null;
    return { monto: fuente.monto, fecha: d.toISOString(), diasRestantes: daysBetween(base, d) };
  }

  // Recurrentes: iterar desde el ancla hasta superar `hoy`.
  let ocurrencia = startOfDay(inicio);
  if (fuente.periodicidad === 'MENSUAL' && fuente.diaMes) {
    ocurrencia = setDayOfMonth(ocurrencia, fuente.diaMes);
  }
  if (fuente.periodicidad === 'QUINCENAL' && fuente.diaMes) {
    ocurrencia = setDayOfMonth(ocurrencia, fuente.diaMes);
  }

  let iteraciones = 0;
  const MAX_ITER = 100000;
  while (ocurrencia.getTime() <= base.getTime()) {
    ocurrencia = stepDate(ocurrencia, fuente.periodicidad);
    if (fuente.periodicidad === 'MENSUAL' && fuente.diaMes) {
      ocurrencia = setDayOfMonth(ocurrencia, fuente.diaMes);
    }
    if (++iteraciones > MAX_ITER) return null;
  }

  if (fin && ocurrencia.getTime() > fin.getTime()) return null;

  return {
    monto: fuente.monto,
    fecha: ocurrencia.toISOString(),
    diasRestantes: daysBetween(base, ocurrencia),
  };
}

/** Consolida próximos ingresos (ordenados por cercanía). Maneja múltiples fuentes. */
export function calcularProximosIngresos(
  fuentes: FuenteIngreso[],
  hoy: Date,
): ProximoIngreso[] {
  return fuentes
    .map((f) => calcularProximoIngreso(f, hoy))
    .filter((p): p is ProximoIngreso => p !== null)
    .sort((a, b) => a.diasRestantes - b.diasRestantes);
}

/**
 * Ingresos PROYECTADOS dentro de un horizonte de días (money futura, nunca real).
 * Las fuentes irregulares/qué-varían no aportan proyección determinista.
 */
export function calcularIngresosProyectados(
  fuentes: FuenteIngreso[],
  hoy: Date,
  horizonteDias: number,
): number {
  const finHorizonte = addDays(startOfDay(hoy), Math.max(0, horizonteDias));
  const montos: number[] = [];
  for (const fuente of fuentes) {
    if (!fuente.activo || fuente.periodicidad === 'IRREGULAR') continue;
    const inicio = parseDate(fuente.fechaInicio);
    if (!inicio) continue;
    const fin = parseDate(fuente.fechaFin ?? null);

    let ocurrencia = startOfDay(inicio);
    if (fuente.diaMes) ocurrencia = setDayOfMonth(ocurrencia, fuente.diaMes);

    // Alinear al primer cobro dentro del horizonte (o desde el ancla).
    let iteraciones = 0;
    const MAX_ITER = 100000;
    while (ocurrencia.getTime() <= finHorizonte.getTime()) {
      if (ocurrencia.getTime() > hoy.getTime()) {
        montos.push(fuente.monto);
      }
      if (fin && ocurrencia.getTime() > fin.getTime()) break;
      if (fuente.periodicidad === 'UNICO') break;
      ocurrencia = stepDate(ocurrencia, fuente.periodicidad);
      if (fuente.diaMes) ocurrencia = setDayOfMonth(ocurrencia, fuente.diaMes);
      if (++iteraciones > MAX_ITER) break;
    }
  }
  return sumMoney(montos);
}

/**
 * Gastos PENDIENTES (obligaciones recurrentes proyectadas hasta un horizonte).
 * Son PROYECCIÓN de compromisos, no gastos reales.
 */
export function calcularGastosPendientes(
  gastos: GastoRecurrente[],
  hoy: Date,
  horizonteDias: number,
): number {
  const finHorizonte = addDays(startOfDay(hoy), Math.max(0, horizonteDias));
  const montos: number[] = [];
  for (const g of gastos) {
    if (!g.activo) continue;
    const inicio = parseDate(g.fechaInicio);
    if (!inicio) continue;
    const fin = parseDate(g.fechaFin ?? null);

    let ocurrencia = startOfDay(inicio);
    if (g.diaMes) ocurrencia = setDayOfMonth(ocurrencia, g.diaMes);

    let iteraciones = 0;
    const MAX_ITER = 100000;
    while (ocurrencia.getTime() <= finHorizonte.getTime()) {
      if (ocurrencia.getTime() > hoy.getTime()) {
        montos.push(g.monto);
      }
      if (fin && ocurrencia.getTime() > fin.getTime()) break;
      if (g.periodicidad === 'UNICO') break;
      if (g.periodicidad === 'IRREGULAR') break;
      ocurrencia = stepDate(ocurrencia, g.periodicidad);
      if (g.diaMes) ocurrencia = setDayOfMonth(ocurrencia, g.diaMes);
      if (++iteraciones > MAX_ITER) break;
    }
  }
  return sumMoney(montos);
}

/** DINERO ACTUAL (real): saldo neto ya registrado. */
export function calcularDineroActual(saldoReal: number): number {
  return round2(saldoReal);
}

/**
 * DINERO DISPONIBLE ("puedes gastar"): saldo real menos obligaciones
 * pendientes menos ahorro objetivo del período. Puede ser negativo (déficit).
 */
export function calcularDineroDisponible(
  saldoReal: number,
  obligacionesPendientes: number,
  ahorroObjetivoPeriodo: number,
): number {
  return round2(saldoReal - obligacionesPendientes - ahorroObjetivoPeriodo);
}

/**
 * "PUEDES GASTAR POR DÍA": disponible repartido entre los días restantes del
 * ciclo. NUNCA divide por 30 ciegamente. Devuelve null si no hay referencia
 * temporal (ej. sin próximo ingreso) o el horizonte es 0.
 */
export function calcularPuedeGastarPorDia(
  disponible: number,
  diasRestantes: number | null,
): number | null {
  if (diasRestantes == null || diasRestantes <= 0) return null;
  return round2(disponible / diasRestantes);
}

/** PROYECCIÓN disponible: saldo real + ingresos proyectados - obligaciones. */
export function calcularProyeccion(
  saldoReal: number,
  ingresosProyectados: number,
  obligacionesPendientes: number,
): number {
  return round2(saldoReal + ingresosProyectados - obligacionesPendientes);
}

/** Equivalencias del ahorro objetivo a distintas ventanas temporales. */
export function calcularAhorroPeriodo(
  ahorro: AhorroObjetivo | null | undefined,
): {
  montoBase: number;
  periodicidad: AhorroObjetivo['periodicidad'] | null;
  diario: number;
  semanal: number;
  quincenal: number;
  mensual: number;
  anual: number;
} {
  if (!ahorro || ahorro.monto <= 0) {
    return {
      montoBase: 0,
      periodicidad: null,
      diario: 0,
      semanal: 0,
      quincenal: 0,
      mensual: 0,
      anual: 0,
    };
  }
  const m = ahorro.monto;
  let diario = 0;
  switch (ahorro.periodicidad) {
    case 'DIARIO':
      diario = m;
      break;
    case 'SEMANAL':
      diario = m / 7;
      break;
    case 'QUINCENAL':
      diario = m / 15;
      break;
    case 'MENSUAL':
      diario = m / 30.44;
      break;
    case 'ANUAL':
      diario = m / 365;
      break;
  }
  return {
    montoBase: round2(m),
    periodicidad: ahorro.periodicidad,
    diario: round2(diario),
    semanal: round2(diario * 7),
    quincenal: round2(diario * 15),
    mensual: round2(diario * 30.44),
    anual: round2(diario * 365),
  };
}

/** AHORRO ADICIONAL: presupuesto - gastado (solo si se gastó menos). */
export function calcularAhorroAdicional(
  presupuesto: number | null | undefined,
  gastado: number | null | undefined,
): number {
  if (presupuesto == null || gastado == null) return 0;
  const sobrante = subMoney(presupuesto, gastado);
  return sobrante > 0 ? sobrante : 0;
}

/** Progreso y faltante de una meta de ahorro (null-safe, sin NaN/Infinity). */
export function calcularProgresoMeta(actual: number, objetivo: number): ResultadoMeta {
  const objetivoSafe = objetivo > 0 ? objetivo : 0;
  const actualSafe = actual >= 0 ? actual : 0;
  if (objetivoSafe === 0) {
    return { objetivo: 0, actual: actualSafe, progreso: 0, faltante: 0 };
  }
  const progreso = Math.min(100, Math.round((actualSafe / objetivoSafe) * 10_000) / 100);
  const faltante = subMoney(objetivoSafe, actualSafe);
  return {
    objetivo: round2(objetivoSafe),
    actual: round2(actualSafe),
    progreso,
    faltante: faltante > 0 ? faltante : 0,
  };
}

/**
 * FECHA ESTIMADA de cumplimiento de una meta dado el faltante y un ritmo de
 * ahorro por período (en "meses"). null si no hay ritmo o ya está cumplida.
 */
export function calcularFechaEstimada(
  faltante: number,
  ahorroPromedioPeriodo: number | null | undefined,
  hoy: Date,
): { mesesEstimados: number | null; fechaEstimada: string | null } {
  if (
    faltante <= 0 ||
    ahorroPromedioPeriodo == null ||
    ahorroPromedioPeriodo <= 0
  ) {
    return { mesesEstimados: null, fechaEstimada: null };
  }
  const meses = faltante / ahorroPromedioPeriodo;
  if (!Number.isFinite(meses)) return { mesesEstimados: null, fechaEstimada: null };
  const dias = Math.ceil(meses * 30.44);
  const fecha = addDays(startOfDay(hoy), dias);
  return {
    mesesEstimados: round2(meses),
    fechaEstimada: fecha.toISOString(),
  };
}

/** Escenarios "si ahorro X, termino en Y". */
export function calcularEscenariosMeta(
  faltante: number,
  tasas: number[],
  hoy: Date,
): EscenarioMeta[] {
  return tasas.map((tasa) => {
    const { mesesEstimados, fechaEstimada } = calcularFechaEstimada(faltante, tasa, hoy);
    return { montoPeriodo: round2(tasa), mesesEstimados, fechaEstimada };
  });
}

/** Nivel de alerta y mensaje según estado financiero. */
export function evaluarAlerta(estado: {
  disponible: number;
  ahorroAdicional: number;
  gastadoPeriodo?: number | null;
  presupuestoPeriodo?: number | null;
}): { nivel: NivelAlerta; mensaje: string } {
  if (estado.ahorroAdicional > 0) {
    return {
      nivel: 'SALUDABLE',
      mensaje: 'Vas bien: estás gastando menos de lo planeado.',
    };
  }
  if (
    estado.presupuestoPeriodo != null &&
    estado.gastadoPeriodo != null &&
    estado.gastadoPeriodo > estado.presupuestoPeriodo
  ) {
    return {
      nivel: 'RIESGO',
      mensaje: 'Has superado tu presupuesto. Reduce gastos para proteger tus metas.',
    };
  }
  if (estado.disponible < 0) {
    return {
      nivel: 'RIESGO',
      mensaje: 'Tu dinero disponible es negativo: tus obligaciones superan tu saldo.',
    };
  }
  return {
    nivel: 'SALUDABLE',
    mensaje: 'Tu situación financiera es saludable.',
  };
}

/* ----------------------------------------------------------------------------
   SIMULADOR "¿PUEDO PERMITIRME ESTO?"
---------------------------------------------------------------------------- */

export function simularCompra(params: {
  disponibleActual: number;
  monto: number;
  ahorroObjetivoPeriodo?: number | null;
  presupuestoPeriodo?: number | null;
  gastadoPeriodo?: number | null;
}): ResultadoSimulacion {
  const monto = params.monto > 0 ? params.monto : 0;
  const disponibleActual = round2(params.disponibleActual);
  const disponibleDespues = subMoney(disponibleActual, monto);

  let impactoPresupuesto: number | null = null;
  if (params.presupuestoPeriodo != null && params.presupuestoPeriodo > 0) {
    impactoPresupuesto = Math.round((monto / params.presupuestoPeriodo) * 1000) / 10;
  }

  let impactoAhorro: number | null = null;
  const ahorro = params.ahorroObjetivoPeriodo ?? 0;
  if (ahorro > 0) {
    impactoAhorro = subMoney(ahorro, Math.max(0, subMoney(disponibleDespues, 0)));
  }

  let nivel: NivelAlerta;
  let mensaje: string;

  if (disponibleDespues >= 0 && (params.ahorroObjetivoPeriodo ?? 0) > 0 && monto <= 0) {
    nivel = 'SALUDABLE';
    mensaje = 'Sin compra que evaluar.';
  } else if (disponibleDespues < 0) {
    nivel = 'RIESGO';
    mensaje = 'Esta compra supera tu dinero disponible: podría dejarte en negativo.';
  } else if (
    params.ahorroObjetivoPeriodo != null &&
    params.ahorroObjetivoPeriodo > 0 &&
    disponibleDespues < params.ahorroObjetivoPeriodo
  ) {
    nivel = 'ATENCION';
    mensaje = 'Puedes hacerlo, pero reducirá tu margen para ahorrar este período.';
  } else {
    nivel = 'SALUDABLE';
    mensaje = 'Puedes hacerlo sin comprometer tu ahorro ni tus obligaciones.';
  }

  return {
    disponibleActual,
    disponibleDespues,
    impactoPresupuesto,
    impactoAhorro,
    nivel,
    mensaje,
  };
}

/* ----------------------------------------------------------------------------
   ORQUESTADOR: RESUMEN DEL COPILOTO
---------------------------------------------------------------------------- */

export interface ResumenCopiloto {
  dineroActual: number;
  /** Obligaciones recurrentes proyectadas hasta el próximo ingreso. */
  gastosPendientes: number;
  ahorroObjPeriodo: number;
  dineroDisponible: number;
  puedeGastarPorDia: number | null;
  diasHastaProximoIngreso: number | null;
  proximoIngreso: ProximoIngreso | null;
  proximosIngresos: ProximoIngreso[];
  proyeccion: number;
  ahorroAdicional: number;
  nivel: NivelAlerta;
  mensaje: string;
}

export function construirResumen(estado: EstadoFinanciero): ResumenCopiloto {
  const hoy = startOfDay(estado.hoy);

  // Referencia temporal: próximo ingreso más cercano.
  const proximos = calcularProximosIngresos(estado.fuentesIngreso ?? [], hoy);
  const proximo = proximos[0] ?? null;
  const diasHastaProximoIngreso = proximo ? proximo.diasRestantes : null;

  // Horizonte de gastos pendientes = hasta el próximo ingreso (o 30 días si no hay).
  const horizonte = diasHastaProximoIngreso != null
    ? Math.max(1, diasHastaProximoIngreso)
    : 30;
  const gastosRecurrentes = calcularGastosPendientes(estado.gastosRecurrentes ?? [], hoy, horizonte);
  const gastosPendientes = sumMoney([gastosRecurrentes, estado.obligacionesPendientes ?? 0]);

  const ahorroObj = calcularAhorroPeriodo(estado.ahorroObjetivo);
  const ahorroObjPeriodo = ahorroObj.mensual;

  const dineroActual = calcularDineroActual(estado.saldoReal);
  const dineroDisponible = calcularDineroDisponible(
    estado.saldoReal,
    gastosPendientes,
    ahorroObjPeriodo,
  );

  const puedeGastarPorDia = calcularPuedeGastarPorDia(dineroDisponible, diasHastaProximoIngreso);

  const ingresosProyectados = calcularIngresosProyectados(
    estado.fuentesIngreso ?? [],
    hoy,
    horizonte,
  );
  const proyeccion = calcularProyeccion(estado.saldoReal, ingresosProyectados, gastosPendientes);

  const ahorroAdicional = calcularAhorroAdicional(
    estado.presupuestoPeriodo,
    estado.gastadoPeriodo,
  );

  const { nivel, mensaje } = evaluarAlerta({
    disponible: dineroDisponible,
    ahorroAdicional,
    gastadoPeriodo: estado.gastadoPeriodo,
    presupuestoPeriodo: estado.presupuestoPeriodo,
  });

  return {
    dineroActual,
    gastosPendientes,
    ahorroObjPeriodo,
    dineroDisponible,
    puedeGastarPorDia,
    diasHastaProximoIngreso,
    proximoIngreso: proximo,
    proximosIngresos: proximos,
    proyeccion,
    ahorroAdicional,
    nivel,
    mensaje,
  };
}