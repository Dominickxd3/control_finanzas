/* ============================================================================
   TIPOS COMPARTIDOS - coinciden con las respuestas de la API NestJS
============================================================================ */

import type { Modulo } from "@cf/shared";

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
  TarjetaId?: number | null;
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
  admin?: boolean;
  /** Modulos que un administrador le quito */
  bloqueados?: string[];
  /** Aun no se registro desde donde ingreso en esta sesion */
  pedirUbicacion?: boolean;
}

/** Una cuenta, vista por el administrador */
export interface Persona {
  Id: number;
  Nombre: string;
  Email: string;
  FechaCreacion: string;
  /** P pendiente, A aceptada, R rechazada, B bloqueada */
  Estado: "P" | "A" | "R" | "B";
  Rol: "A" | "U";
  Bloqueados: Modulo[];
  UltimoIngreso: string | null;
  Sesiones: number;
}

export interface IngresoRegistrado {
  Id: number;
  UsuarioId: number;
  Fecha: string;
  Resultado: "INGRESO" | "SOLICITUD" | "CLAVE" | "NEGADO";
  Metodo: "C" | "G";
  Ip: string | null;
  Navegador: string | null;
  Latitud: number | null;
  Longitud: number | null;
  PrecisionM: number | null;
  SinUbicacion: string | null;
  CerradaEn: string | null;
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
export interface PlanMensual {
  Sueldo?: number | null;
  Descuentos?: { Nombre: string; Monto: number }[];
  /** Lo recibido de verdad este mes, si es distinto del neto */
  IngresoMes?: number | null;
  /** Neto de la boleta de este mes: si existe, es lo que se usa */
  Boleta?: number | null;
  /** Lo que recibe en el mes en curso: el neto o el monto ajustado */
  Ingreso: number | null;
  Gasto: number | null;
}

export interface Boleta {
  /** M: sueldo del mes (o sin dato), G: gratificacion, C: CTS */
  Tipo?: "M" | "G" | "C";
  /** AAAA-MM */
  Mes: string;
  Ingresos: number;
  Descuentos: { Nombre: string; Monto: number }[];
  Neto: number;
  /** Ingreso que creo la boleta */
  TransaccionId?: number | null;
}

export interface CorreoAvisos {
  Activo: boolean;
  /** El servidor tiene configurado el envio (SMTP_*) */
  Disponible: boolean;
  Correo: string;
}

export interface Tarjeta {
  Id: number;
  Banco: string;
  Alias: string;
  /** C credito, D debito, B billetera digital */
  Tipo: "C" | "D" | "B";
  /** null en las billeteras */
  Ultimos4: string | null;
  Marca: "VISA" | "MASTERCARD" | "AMEX" | null;
  Moneda: "PEN" | "USD";
  LineaCredito: number | null;
  DiaCorte: number | null;
  DiaPago: number | null;
  /** Billeteras: la tarjeta de donde sale el dinero */
  VinculadaId?: number | null;
  /** Billeteras con saldo propio: todo lo que se le ha puesto (ver saldoBilletera) */
  Fondos?: number | null;
  /** Los que tuvo antes de renovarla: sus estados antiguos los llevan */
  NumerosAnteriores?: string[];
}
