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