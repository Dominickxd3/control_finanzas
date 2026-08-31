/* ============================================================================
   TIPOS COMPARTIDOS - coinciden con las respuestas de la API NestJS
============================================================================ */

export type TipoCategoria = "I" | "G";

export interface Categoria {
  Id: number;
  Nombre: string;
  Tipo: TipoCategoria;
  Icono: string | null;
  Color: string | null;
}

export interface Transaccion {
  Id: number;
  UsuarioId: number;
  CategoriaId: number;
  Monto: number;
  Fecha: string;
  Descripcion: string | null;
  categoria?: Categoria;
}

export interface MetaAhorro {
  Id: number;
  UsuarioId: number;
  Nombre: string;
  MontoObjetivo: number;
  MontoActual: number;
  FechaLimite: string | null;
  Progreso: number;
}

export interface Usuario {
  id: number;
  nombre: string;
  email: string;
}

export interface ResumenDashboard {
  balanceTotal: number;
  ingresosMes: number;
  gastosMes: number;
  ultimasTransacciones: Transaccion[];
  gastosPorCategoria: { categoria: string; color: string | null; total: number }[];
  metas: { id: number; nombre: string; montoObjetivo: number; montoActual: number; progreso: number }[];
}

export interface AuthResponse {
  accessToken: string;
  user: Usuario;
}

/* ============================================================================
   TIPOS DEL "COPILOTO FINANCIERO" (coinciden con /api/finanzas)
============================================================================ */

export type Periodicidad =
  | "DIARIO"
  | "SEMANAL"
  | "QUINCENAL"
  | "MENSUAL"
  | "ANUAL"
  | "UNICO"
  | "IRREGULAR";

export type NivelAlerta = "SALUDABLE" | "ATENCION" | "RIESGO";

export interface FuenteIngreso {
  Id: number;
  UsuarioId: number;
  Nombre: string;
  Monto: number;
  Periodicidad: Periodicidad;
  EsFijo: boolean;
  TipoIngreso: string | null;
  FechaInicio: string;
  FechaFin: string | null;
  DiaMes: number | null;
  Notas: string | null;
  Activo: boolean;
}

export interface GastoRecurrente {
  Id: number;
  UsuarioId: number;
  CategoriaId: number | null;
  Nombre: string;
  Monto: number;
  Periodicidad: Periodicidad;
  FechaInicio: string;
  FechaFin: string | null;
  DiaMes: number | null;
  Activo: boolean;
}

export interface Presupuesto {
  Id: number;
  UsuarioId: number;
  CategoriaId: number | null;
  Periodicidad: Exclude<Periodicidad, "UNICO" | "IRREGULAR">;
  Monto: number;
  FechaInicio: string;
  Activo: boolean;
}

export interface ConfigAhorro {
  Id: number;
  UsuarioId: number;
  Monto: number;
  Periodicidad: Exclude<Periodicidad, "UNICO" | "IRREGULAR">;
  Activo: boolean;
}

export interface AhorroEquivalencias {
  montoBase: number;
  periodicidad: ConfigAhorro["Periodicidad"] | null;
  diario: number;
  semanal: number;
  quincenal: number;
  mensual: number;
  anual: number;
}

export interface ProximoIngreso {
  monto: number;
  fecha: string;
  diasRestantes: number;
}

export interface AlertaCategoria {
  categoria: string;
  mesActual: number;
  mesAnterior: number;
  variacion: number; // en %
  nivel: NivelAlerta;
  mensaje: string;
}

export interface FondoEmergencia {
  mensual: number;
  unMes: number;
  tresMeses: number;
  seisMeses: number;
}

export interface MetaProyectada {
  id: number;
  nombre: string;
  objetivo: number;
  actual: number;
  progreso: number;
  faltante: number;
  fechaEstimada: string | null;
  escenarios: {
    montoPeriodo: number;
    mesesEstimados: number | null;
    fechaEstimada: string | null;
  }[];
}

export interface ResumenFinanciero {
  dineroActual: number;
  gastosPendientes: number;
  ahorroObjetivo: AhorroEquivalencias;
  dineroDisponible: number;
  puedeGastarPorDia: number | null;
  diasHastaProximoIngreso: number | null;
  proximoIngreso: ProximoIngreso | null;
  proyeccion: number;
  ahorroAdicional: number;
  nivel: NivelAlerta;
  mensaje: string;
  metas: MetaProyectada[];
  alertasPorCategoria: AlertaCategoria[];
  fondoEmergencia: FondoEmergencia;
}

export interface ResultadoSimulacion {
  disponibleActual: number;
  disponibleDespues: number;
  impactoPresupuesto: number | null;
  impactoAhorro: number | null;
  nivel: NivelAlerta;
  mensaje: string;
  dineroActual: number;
  proyeccion: number;
  aviso: string;
}