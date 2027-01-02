/* ============================================================================
   TIPOS COMPARTIDOS - coinciden con las respuestas de la API NestJS
============================================================================ */

import type { CambioSoporte, Modulo, Motivo, PagoAnotado, Plantilla } from "@cf/shared";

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
  /** En que se gasto; la descripcion dice a quien se pago */
  Motivo?: string | null;
  /** "13:20", si la dio el banco o Yape */
  Hora?: string | null;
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
  /** Cuando se creo la cuenta */
  desde?: string;
  admin?: boolean;
  /** Modulos que un administrador le quito */
  bloqueados?: string[];
  /** Aun no se registro desde donde ingreso en esta sesion */
  pedirUbicacion?: boolean;
}

/** Donde la persona tiene su cuenta abierta */
export interface Sesion {
  Id: number;
  Fecha: string;
  Metodo: "C" | "G";
  Navegador: string | null;
  /** La que se esta usando */
  Actual: boolean;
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

/** Algo relacionado con la ayuda de un administrador */
export interface RegistroSoporte {
  Id: number;
  /** Nombre de quien lo hizo */
  Por: string;
  Accion: "PERMITIO" | "RETIRO" | "ENTRO" | "TELEGRAM" | "AVISOS" | CambioSoporte;
  /** Veces seguidas que hizo lo mismo */
  Veces?: number;
  Fecha: string;
  Vence: string | null;
  CerradaEn: string | null;
}
/** Que administrador entro a mirar la cuenta y cuando. Falta el script 024 si no esta disponible */
export interface Soporte {
  Disponible: boolean;
  Registro: RegistroSoporte[];
}
/** Como tiene su cuenta una persona, sin montos; null en lo que no se pudo saber */
export interface Configuracion {
  Medios: { Banco: string; Tipo: "C" | "D" | "B"; Ultimos4: string | null; Marca: string | null; SinFechas: boolean }[];
  Cantidades: { Movimientos: number | null; Estados: number | null; Boletas: number | null; Avisos: number | null };
  Telegram: boolean | null;
  Correo: boolean | null;
  Ingreso: "C" | "G" | null;
  Fallidos: number | null;
  Soporte: Soporte;
}

/** Algo que le fallo a una persona; `Codigo` es null si fue en la pantalla */
/** Como salio la lectura de un archivo. Motivo null: bien */
export interface Importacion {
  Id: number;
  UsuarioId: number;
  Fecha: string;
  Tipo: "ESTADO" | "BOLETA";
  Formato: "PDF" | "EXCEL";
  Banco: string | null;
  PlantillaId: number | null;
  Motivo: Motivo | null;
  Leidos: number;
}
export type PlantillaBoleta = Plantilla & { Id: number };
export interface ErrorRegistrado {
  Id: number;
  Fecha: string;
  Codigo: number | null;
  Lugar: string;
  Mensaje: string;
  Navegador: string | null;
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
  /** No fijo un plan: es el promedio de estas boletas */
  DeBoletas?: number;
}

export interface VideoAyuda {
  Id: number;
  Youtube: string;
  Titulo: string;
  Fecha: string;
  Visto: boolean;
  /** Solo llega al administrador */
  VistoPor?: number[];
}

export interface Boleta {
  /** M: sueldo del mes (o sin dato), G: gratificacion, C: CTS */
  Tipo?: "M" | "G" | "C";
  /** AAAA-MM */
  Mes: string;
  Ingresos: number;
  /** Adelanto: ya lo habia recibido, no lo pierde */
  Descuentos: { Nombre: string; Monto: number; Adelanto?: true }[];
  /** Todo lo que recibio en el mes, adelantos incluidos */
  Neto: number;
  /** Ingreso que creo la boleta */
  TransaccionId?: number | null;
}

/** Avisos del banco leidos por correo, solo los del usuario */
export interface Buzon {
  /** El servidor tiene configurado el correo de la app (BUZON_*) */
  Disponible: boolean;
  Direccion: string | null;
  /** Pagina de Google donde se autoriza el reenvio */
  Enlace: string | null;
  UltimaLectura: string | null;
  Error: string | null;
  SinLeer: { Asunto: string; Fecha: string }[];
  /** Correos antiguos reenviados como adjuntos en el ultimo dia, ya comparados con lo registrado */
  Anteriores?: { Nuevos: number; Repetidos: number; Gastos: number; YaRegistrados: number; SinComprobar: number; Error: string | null } | null;
  Movimientos: { Id: number; Tipo: "S" | "G" | "T" | "C"; Fecha: string; Hora?: string | null; Monto: number; Cuenta: string | null; Tarjeta: string | null; Detalle: string | null; /** Gasto de una compra; null si falta su tarjeta */ TransaccionId: number | null }[];
  /** Pagos de tarjeta que anoto la persona */
  Pagos?: PagoAnotado[];
}
export interface Telegram {
  /** El servidor tiene la llave del bot (TELEGRAM_BOT_TOKEN) */
  Disponible: boolean;
  Bot: string | null;
  Conectado: boolean;
  Error: string | null;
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
  /** Las que fue antes de que el banco la cambiara, la mas reciente primero */
  Cambios?: { Id: number; Alias: string; Ultimos4: string; Hasta: string }[];
  /** Debito: ultimos digitos de su cuenta de ahorros, y de las que tuvo antes */
  Cuentas?: string[];
}
