/* Esquemas Zod compartidos por la API y la web: una sola fuente de validacion. */
import { z } from "zod";
import { totalDescuentos } from "./neto.js";

export * from "./avisos.js";
export * from "./documentos.js";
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
  .min(6, "La contraseña debe tener al menos 6 caracteres")
  .max(200);

export const loginSchema = z.object({ Email: email, Password: password });
export const registroSchema = z.object({ Nombre: texto(2, 100, "El nombre"), Email: email, Password: password });
export const googleSchema = z.object({ Token: z.string().min(20).max(5000) });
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

export const transaccionSchema = z.object({
  CategoriaId: z.number().int().positive("Elige una categoria"),
  Monto: dinero(0.01, "El monto debe ser mayor a 0"),
  Fecha: fecha,
  Descripcion: z.string().trim().max(255, "La descripcion no puede exceder 255 caracteres").optional(),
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

/* Una boleta de cada tipo por mes; el neto se calcula */
export const boletaSchema = z
  .object({
    /* Sin tipo es la del sueldo */
    Tipo: z.enum(["M", "G", "C"]).optional(),
    Mes: z.string().regex(/^20\d{2}-(0[1-9]|1[0-2])$/, "Elija el mes de la boleta"),
    Ingresos: dinero(0.01, "Los ingresos deben ser mayores a 0"),
    Descuentos: descuentos(15),
    /* Dia del deposito: registra el neto como ingreso. Sin fecha, no hay ingreso */
    FechaIngreso: fecha.optional(),
  })
  .refine((b) => totalDescuentos(b.Descuentos) < b.Ingresos, "Los descuentos deben ser menores que los ingresos");

/* Consumos ya revisados de un estado de cuenta */
export const importarSchema = z.object({
  /* Con que se pagaron; un movimiento puede indicar otra (el Yape que sale de esta cuenta) */
  TarjetaId: z.number().int().positive(),
  Movimientos: z.array(conSigno).min(1, "Elija al menos un gasto").max(1000, "Máximo 1000 gastos por vez"),
});

const ids = z.array(z.number().int().positive()).min(1, "Elija al menos un gasto").max(1000, "Máximo 1000 gastos por vez");
/* Deshacer una importacion, o pasarla a la tarjeta correcta */
export const retirarSchema = z.object({ Ids: ids });
export const moverSchema = z.object({ Ids: ids, TarjetaId: z.number().int().positive() });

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

export const recargaSchema = z.object({ Monto: dinero(0.01, "El monto debe ser mayor a 0") });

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
export type RecargaInput = z.infer<typeof recargaSchema>;
