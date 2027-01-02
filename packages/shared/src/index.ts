/* Esquemas Zod compartidos por la API y la web: una sola fuente de validacion. */
import { z } from "zod";
import { MOTIVOS, NOMBRES_BANCOS, type Motivo } from "./documentos.js";
import { pagoFinal, totalDescuentos } from "./neto.js";
import { idYoutube } from "./youtube.js";

export * from "./avisos.js";
export * from "./clasificar.js";
export * from "./documentos.js";
export * from "./planillas.js";
export * from "./formato.js";
export * from "./neto.js";
export * from "./pagos.js";

const dinero = (min: number, mensaje: string) =>
  z
    .number({ error: "El monto debe ser numerico" })
    .min(min, mensaje)
    .max(9_999_999_999.99, "Monto demasiado grande")
    .refine((v) => Math.abs(v * 100 - Math.round(v * 100)) < 1e-4, "Maximo 2 decimales");

const texto = (min: number, max: number, campo: string) =>
  z
    .string({ error: `${campo} es obligatorio` })
    .trim()
    .min(min, `${campo} debe tener al menos ${min} caracteres`)
    .max(max, `${campo} no puede exceder ${max} caracteres`);

const fecha = z
  .string({ error: "Fecha obligatoria" })
  .refine((v) => /^\d{4}-\d{2}-\d{2}/.test(v) && !Number.isNaN(Date.parse(v)), "Fecha no valida (ISO 8601)");

const email = z.email("El correo no es válido").max(255);
const password = z
  .string({ error: "La contraseña es obligatoria" })
  .min(1, "La contraseña es obligatoria")
  .max(200);
/** Solo para las que se crean o cambian: las anteriores, mas cortas, siguen sirviendo para entrar */
export const MIN_CLAVE = 8;
const claveNueva = password.min(MIN_CLAVE, `La contraseña debe tener al menos ${MIN_CLAVE} caracteres`);

/** Numero al azar que guarda cada navegador: el mismo equipo no se cuenta dos veces */
const Equipo = z.string().regex(/^[\w-]{16,64}$/).optional();
export const loginSchema = z.object({ Email: email, Password: password, Equipo });
export const registroSchema = z.object({ Nombre: texto(2, 100, "El nombre"), Email: email, Password: claveNueva });
/* Lo que cada persona cambia de su propia cuenta */
export const nombreSchema = registroSchema.pick({ Nombre: true });
export const claveSchema = z.object({ Actual: z.string({ error: "Escriba su contraseña actual" }).min(1, "Escriba su contraseña actual").max(200), Nueva: claveNueva });
/** Sin Id cierra todas menos la que se esta usando */
export const cerrarSesionesSchema = z.object({ Id: z.number().int().positive().optional() });
export type NombreInput = z.infer<typeof nombreSchema>;
export type ClaveInput = z.infer<typeof claveSchema>;
export type CerrarSesionesInput = z.infer<typeof cerrarSesionesSchema>;
export const googleSchema = z.object({ Token: z.string().min(20).max(5000), Equipo });
/** Algo que fallo en la pantalla, sin pasar por la API */
export const errorPantallaSchema = z.object({ Lugar: z.string().regex(/^\/[\w\-/]{0,100}$/), Mensaje: z.string().trim().min(1).max(500) });
export type ErrorPantallaInput = z.infer<typeof errorPantallaSchema>;
/** Desde donde ingresa: el punto que da el navegador o por que no lo dio */
export const ubicacionSchema = z.union([
  z.object({ Latitud: z.number().min(-90).max(90), Longitud: z.number().min(-180).max(180), PrecisionM: z.number().min(0).max(10_000_000) }),
  z.object({ Motivo: z.enum(["NO_ACEPTO", "BLOQUEADA", "NO_DISPONIBLE"]) }),
]);

/** Lo que un administrador puede quitar a una persona. Inicio, Notificaciones y Perfil los ven todos. */
export const MODULOS = {
  tarjetas: "Wallet",
  transacciones: "Transacciones",
  "metas-ahorro": "Metas de ahorro",
  boletas: "Mis boletas",
  reportes: "Reportes",
} as const;
export type Modulo = keyof typeof MODULOS;
const permisos = {
  Rol: z.enum(["A", "U"]),
  Bloqueados: z.array(z.enum(Object.keys(MODULOS) as [Modulo, ...Modulo[]])).max(10),
};
/** Cuenta que crea un administrador: entra sin pasar por solicitud */
export const personaSchema = registroSchema.extend(permisos);
export const accesoUsuarioSchema = personaSchema.partial().extend({ Estado: z.enum(["A", "R", "B"]).optional() })
  .refine((d) => Object.keys(d).length > 0, "Nada que cambiar");
/** Lo que un administrador puede apagar en la cuenta de otra persona */
export const restablecerSchema = z.object({ Que: z.enum(["TELEGRAM", "AVISOS"]) });
export type RestablecerInput = z.infer<typeof restablecerSchema>;
/** Como salio la lectura de un archivo. Sin montos, nombres ni nada de lo que dice: solo codigos */
export const importacionSchema = z.object({
  Tipo: z.enum(["ESTADO", "BOLETA"]),
  Formato: z.enum(["PDF", "EXCEL"]),
  Banco: z.enum(NOMBRES_BANCOS).nullable().default(null),
  PlantillaId: z.number().int().positive().nullable().default(null),
  /** null: se leyo bien */
  Motivo: z.enum(Object.keys(MOTIVOS) as [Motivo, ...Motivo[]]).nullable(),
  /** Movimientos, o conceptos de la boleta */
  Leidos: z.number().int().min(0).max(20_000),
});
export type ImportacionInput = z.input<typeof importacionSchema>;
export type GoogleInput = z.infer<typeof googleSchema>;
export type UbicacionInput = z.infer<typeof ubicacionSchema>;
export type PersonaInput = z.infer<typeof personaSchema>;
export type AccesoUsuarioInput = z.infer<typeof accesoUsuarioSchema>;

export const tipoSchema = z.enum(["I", "G"], { error: "El tipo debe ser I o G" });

export const categoriaSchema = z.object({
  Nombre: texto(2, 50, "El nombre"),
  Tipo: tipoSchema,
  Icono: z.string().max(50).optional(),
  Color: z.string().regex(/^#[0-9a-fA-F]{6}$/, "El color debe ser hexadecimal (#RRGGBB)").optional(),
});

const hora = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/, "Hora no válida");
export const MAX_MOTIVO = 60;
export const transaccionSchema = z.object({
  CategoriaId: z.number().int().positive("Elige una categoria"),
  Monto: dinero(0.01, "El monto debe ser mayor a 0"),
  Fecha: fecha,
  Descripcion: z.string().trim().max(255, "La descripcion no puede exceder 255 caracteres").optional(),
  /* En que se gasto; la descripcion guarda a quien se pago. "" lo quita */
  Motivo: z.string().trim().max(MAX_MOTIVO, `El motivo no puede exceder ${MAX_MOTIVO} caracteres`).regex(/^[\p{L}\p{M}\d ]*$/u, "El motivo solo puede tener letras y números").optional(),
  /* "" la quita */
  Hora: hora.or(z.literal("")).optional(),
  /* Tarjeta con la que se pago; null la quita */
  TarjetaId: z.number().int().positive().nullable().optional(),
});
/* Una devolucion es un gasto con monto negativo; la API revisa que la categoria sea de gasto */
const conSigno = transaccionSchema.extend({ Monto: dinero(-9_999_999_999.99, "Monto demasiado grande").refine((v) => Math.abs(v) >= 0.01, "El monto debe ser mayor a 0") });
export const transaccionParcialSchema = conSigno.partial();

export const filtrosTransaccionSchema = z.object({
  tipo: tipoSchema.optional(),
  categoriaId: z.coerce.number().int().positive().optional(),
  desde: fecha.optional(),
  hasta: fecha.optional(),
});

export const metaSchema = z.object({
  Nombre: texto(2, 100, "El nombre"),
  MontoObjetivo: dinero(0.01, "El monto objetivo debe ser mayor a 0"),
  MontoActual: dinero(0, "El monto actual no puede ser negativo").optional(),
  FechaLimite: fecha.optional(),
});
/* "" limpia la fecha limite al actualizar */
export const metaParcialSchema = metaSchema.partial().extend({ FechaLimite: fecha.or(z.literal("")).optional() });

/* Abono a una meta: se envia lo abonado, nunca el total ya sumado */
export const abonoSchema = z.object({ Monto: dinero(0.01, "El abono debe ser mayor a 0") });

/* Sueldo, descuentos fijos y lo maximo que quiere gastar cada mes; no son movimientos.
   IngresoMes reemplaza al neto solo en el mes en curso. */
const descuentos = (max: number) =>
  z
    .array(z.object({ Nombre: texto(2, 40, "El nombre del descuento"), Monto: dinero(0.01, "El descuento debe ser mayor a 0") }))
    .max(max, `Máximo ${max} descuentos`)
    .default([]);

export const planMensualSchema = z
  .object({
    Sueldo: dinero(0.01, "El sueldo debe ser mayor a 0"),
    Descuentos: descuentos(10),
    IngresoMes: dinero(0.01, "Lo recibido este mes debe ser mayor a 0").optional(),
    Gasto: dinero(0.01, "El gasto máximo debe ser mayor a 0").optional(),
  })
  .refine((p) => totalDescuentos(p.Descuentos) < p.Sueldo, "Los descuentos deben ser menores que el sueldo");

/* Video de ayuda: del enlace se guarda solo su codigo */
export const videoSchema = z.object({
  Titulo: texto(3, 80, "El título"),
  Enlace: texto(1, 300, "El enlace").transform((v, ctx) => {
    const id = idYoutube(v);
    if (!id) ctx.addIssue({ code: "custom", message: "Pegue el enlace de un video de YouTube" });
    return id ?? "";
  }),
});
export type VideoInput = z.infer<typeof videoSchema>;

/* Una boleta de cada tipo por mes; el neto se calcula */
export const boletaSchema = z
  .object({
    /* Sin tipo es la del sueldo */
    Tipo: z.enum(["M", "G", "C"]).optional(),
    Mes: z.string().regex(/^20\d{2}-(0[1-9]|1[0-2])$/, "Elija el mes de la boleta"),
    Ingresos: dinero(0.01, "Los ingresos deben ser mayores a 0"),
    /* Adelanto: la boleta lo resta porque ya se pago antes. Con Fecha, ese pago tambien queda como ingreso */
    Descuentos: z
      .array(z.object({ Nombre: texto(2, 40, "El nombre del descuento"), Monto: dinero(0.01, "El descuento debe ser mayor a 0"), Adelanto: z.literal(true).optional(), Fecha: fecha.optional() }))
      .max(18, "Máximo 18 descuentos")
      .refine((l) => l.every((d) => d.Adelanto || !d.Fecha), "Solo un adelanto lleva fecha")
      .default([]),
    /* Dia del deposito: registra el neto como ingreso. Sin fecha, no hay ingreso */
    FechaIngreso: fecha.optional(),
  })
  .refine((b) => pagoFinal(b.Ingresos, b.Descuentos) > 0, "Los descuentos deben ser menores que los ingresos");

/* Consumos ya revisados de un estado de cuenta */
export const importarSchema = z.object({
  /* Con que se pagaron; un movimiento puede indicar otra (el Yape que sale de esta cuenta) */
  TarjetaId: z.number().int().positive(),
  Movimientos: z.array(conSigno.omit({ Motivo: true }).extend({ Hora: hora.optional() })).min(1, "Elija al menos un gasto").max(1000, "Máximo 1000 gastos por vez"),
});

const ids = z.array(z.number().int().positive()).min(1, "Elija al menos un gasto").max(1000, "Máximo 1000 gastos por vez");
/* Deshacer una importacion, o pasarla a la tarjeta correcta */
export const retirarSchema = z.object({ Ids: ids });
/* Pone la categoria de varios y, si no lo tenian, el motivo */
export const clasificarSchema = z.object({ Ids: ids, CategoriaId: z.number().int().positive(), Motivo: transaccionSchema.shape.Motivo });
export type ClasificarInput = z.infer<typeof clasificarSchema>;
export const moverSchema = z.object({ Ids: ids, TarjetaId: z.number().int().positive() });

/* Pago de una tarjeta que la persona anota. Sin cuenta: salio de otra que no tiene en la app */
export const pagoTarjetaSchema = z.object({
  TarjetaId: z.number().int().positive(),
  CuentaId: z.number().int().positive().nullable(),
  Fecha: z.string().regex(/^20\d{2}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/, "Elija el día del pago"),
  Monto: dinero(0.01, "Escriba cuánto pagó"),
  /** Hay uno igual y la persona dijo que es otro */
  Otro: z.boolean().optional(),
});
export type PagoTarjetaInput = z.infer<typeof pagoTarjetaSchema>;

export const correoAvisosSchema = z.object({ Activo: z.boolean() });

const dia = z.number().int().min(1, "Dia entre 1 y 31").max(31, "Dia entre 1 y 31");

export const tarjetaSchema = z.object({
  Banco: texto(2, 60, "El banco"),
  Alias: texto(2, 60, "El alias"),
  /* C credito, D debito, B billetera digital */
  Tipo: z.enum(["C", "D", "B"]),
  Ultimos4: z.string().regex(/^\d{4}$/, "Ingresa solo los ultimos 4 digitos").optional(),
  Marca: z.enum(["VISA", "MASTERCARD", "AMEX"], { error: "Marca no valida" }).optional(),
  Moneda: z.enum(["PEN", "USD"]),
  LineaCredito: dinero(0, "La linea no puede ser negativa").optional(),
  DiaCorte: dia.optional(),
  DiaPago: dia.optional(),
  /* Solo billeteras: la tarjeta de donde sale el dinero o, con saldo propio, todo lo que se le ha puesto */
  VinculadaId: z.number().int().positive().optional(),
  /* Negativo si las devoluciones recibidas superan lo puesto: el saldo es Fondos menos lo gastado */
  Fondos: dinero(-9_999_999_999.99, "Monto demasiado grande").optional(),
})
  .refine((t) => t.Tipo === "B" || !!t.Ultimos4, "Ingresa solo los ultimos 4 digitos")
  .refine((t) => t.VinculadaId === undefined || t.Fondos === undefined, "Elija saldo propio o una tarjeta vinculada, no ambos");

/* Los que tuvo antes la tarjeta: reemplaza la lista completa */
export const numerosAnterioresSchema = z.object({
  Numeros: z.array(z.string().regex(/^\d{4}$/, "Cada número anterior debe tener 4 dígitos")).max(10, "Máximo 10 números anteriores").transform((n) => [...new Set(n)]),
});

/* Lo leido de los estados de cuenta de una tarjeta de credito: cada cierre con lo que habia que pagar y la linea usada, y los pagos que recibio */
const diaIso = z.string().regex(/^2\d{3}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])$/, "Fecha no válida");
export const estadoTarjetaSchema = z.object({
  cierres: z.array(z.object({ hasta: diaIso, total: dinero(-9_999_999_999.99, "Total no válido").nullable(), utilizada: dinero(0, "Línea no válida").optional(), descontados: z.array(dinero(0, "Pago no válido")).max(200).optional() }))
    .max(600, "Demasiados estados de cuenta").refine((l) => new Set(l.map((c) => c.hasta)).size === l.length, "Hay dos cierres con la misma fecha"),
  pagos: z.array(z.object({ Fecha: diaIso, Monto: dinero(0.01, "El pago debe ser mayor a 0") })).max(5000, "Demasiados pagos"),
});
export type EstadoTarjetaInput = z.infer<typeof estadoTarjetaSchema>;

/* El banco la cambio por otra (upgrade, robo o renovacion): los datos de la nueva y el dia del cambio */
export const cambioTarjetaSchema = z.object({
  Alias: texto(2, 60, "El nombre"),
  Ultimos4: z.string().regex(/^\d{4}$/, "Escriba solo los últimos 4 dígitos"),
  Marca: z.enum(["VISA", "MASTERCARD", "AMEX"], { error: "Marca no valida" }).optional(),
  LineaCredito: dinero(0, "La linea no puede ser negativa").optional(),
  DiaCorte: dia.optional(),
  DiaPago: dia.optional(),
  Fecha: z.iso.date("Fecha no válida"),
});
export type CambioTarjetaInput = z.infer<typeof cambioTarjetaSchema>;

/* Finales de la cuenta de ahorros de una tarjeta de debito, la actual y las anteriores: reemplaza la lista completa */
export const cuentasSchema = z.object({
  Cuentas: z.array(z.string().regex(/^\d{3,4}$/, "Escriba solo los últimos 3 o 4 dígitos de la cuenta")).max(10, "Máximo 10 cuentas").transform((n) => [...new Set(n)]),
});

export const recargaSchema = z.object({ Monto: dinero(0.01, "El monto debe ser mayor a 0") });

/* La hora de lo ya registrado, cuando el banco la da despues */
export const horasSchema = z.object({ Horas: z.array(z.object({ Id: z.number().int().positive(), Hora: hora })).min(1).max(1000) });
export type HorasInput = z.infer<typeof horasSchema>;

export type LoginInput = z.infer<typeof loginSchema>;
export type RegistroInput = z.infer<typeof registroSchema>;
export type CategoriaInput = z.infer<typeof categoriaSchema>;
export type TransaccionInput = z.infer<typeof transaccionSchema>;
export type FiltrosTransaccion = z.infer<typeof filtrosTransaccionSchema>;
export type MetaInput = z.infer<typeof metaSchema>;
export type MetaParcialInput = z.infer<typeof metaParcialSchema>;
export type AbonoInput = z.infer<typeof abonoSchema>;
export type PlanMensualInput = z.infer<typeof planMensualSchema>;
export type BoletaInput = z.infer<typeof boletaSchema>;
export type ImportarInput = z.infer<typeof importarSchema>;
export type RetirarInput = z.infer<typeof retirarSchema>;
export type MoverInput = z.infer<typeof moverSchema>;
export type CorreoAvisosInput = z.infer<typeof correoAvisosSchema>;
export type TarjetaInput = z.infer<typeof tarjetaSchema>;
export type NumerosAnterioresInput = z.infer<typeof numerosAnterioresSchema>;
export type CuentasInput = z.infer<typeof cuentasSchema>;
export type RecargaInput = z.infer<typeof recargaSchema>;
export * from "./conciliacion.js";
export * from "./correos.js";
export * from "./propios.js";
export * from "./reporte.js";
export * from "./saldos.js";
export * from "./soporte.js";
export * from "./plan-boleta.js";
export * from "./youtube.js";
