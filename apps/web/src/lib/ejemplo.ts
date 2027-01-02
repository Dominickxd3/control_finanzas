/* Datos ficticios del recorrido. Viven solo en la memoria de la pagina, en un cliente aparte (clienteEjemplo):
   nunca se envian al servidor ni se mezclan con los de la persona, y se borran al terminar. */
import { QueryClient } from "@tanstack/react-query";

import { queryClient } from "@/lib/query";
import type { Boleta, Buzon, Categoria, MetaAhorro, PlanMensual, Tarjeta, Transaccion } from "@/lib/types";

const cat = (Id: number, Nombre: string, Tipo: "I" | "G", Color: string): Categoria => ({ Id, Nombre, Tipo, Icono: null, Color });
const SUELDO = cat(1, "Sueldo", "I", "#16734b");
const EXTRA = cat(2, "Otros ingresos", "I", "#0e7490");
const COMIDA = cat(3, "Alimentacion", "G", "#c2410c");
const TRANSPORTE = cat(4, "Transporte", "G", "#2457d6");
const VIVIENDA = cat(5, "Vivienda", "G", "#6d28d9");
const SERVICIOS = cat(6, "Servicios", "G", "#a16207");
const OCIO = cat(7, "Entretenimiento", "G", "#be185d");
const SALUD = cat(8, "Salud", "G", "#0f766e");
const COMPRAS = cat(9, "Compras", "G", "#475569");

export const CREDITO = 900001; // lejos de los numeros reales
const [DEBITO, YAPE] = [900002, 900003];
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/** Todo se calcula desde hoy: la tarjeta siempre esta por vencer y el mes siempre tiene movimientos */
export function datosEjemplo(hoy = new Date()) {
  const hace = (dias: number) => new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() - dias);
  const mes = (atras: number, dia = 1) => new Date(hoy.getFullYear(), hoy.getMonth() - atras, dia);

  const transacciones: Transaccion[] = [];
  const anotar = (cuando: Date, categoria: Categoria, Monto: number, Descripcion: string, TarjetaId: number, Hora?: string) => {
    if (cuando <= hoy) transacciones.push({ Id: 910000 + transacciones.length, UsuarioId: 0, CategoriaId: categoria.Id, Monto, Fecha: `${iso(cuando)}T00:00:00.000Z`, Descripcion, TarjetaId, Hora, categoria });
  };
  for (let m = 0; m < 7; m++) {
    anotar(mes(m), SUELDO, 3800, "Sueldo", DEBITO);
    anotar(mes(m), VIVIENDA, 850, "Alquiler", DEBITO);
    anotar(mes(m, 6), SERVICIOS, 96.4 + m * 3, "Luz y agua", DEBITO);
    anotar(mes(m, 8), SERVICIOS, 79.9, "Internet", CREDITO);
    anotar(mes(m, 15), OCIO, 34.9, "Películas en línea", CREDITO);
    if (m % 2) anotar(mes(m, 18), EXTRA, 450, "Trabajo extra", DEBITO);
  }
  for (let d = 0; d < 200; d++) {
    if (d % 3 === 0) anotar(hace(d), COMIDA, 12 + (d % 5) * 1.5, "Almuerzo", YAPE, "13:20");
    if (d % 7 === 0) anotar(hace(d), COMIDA, 72 + (d % 4) * 9.3, "Supermercado", CREDITO, "18:45");
    if (d % 5 === 0) anotar(hace(d), TRANSPORTE, 9 + (d % 3) * 2.5, "Taxi", YAPE, "08:10");
    if (d % 17 === 4) anotar(hace(d), SALUD, 38.5, "Farmacia", DEBITO);
    if (d % 19 === 6) anotar(hace(d), OCIO, 64, "Salida con amigos", CREDITO, "20:30");
  }
  // Una compra en 12 cuotas: va por la cuarta
  for (let n = 4; n >= 1; n--) anotar(new Date(hoy.getFullYear(), hoy.getMonth() - (4 - n), hoy.getDate() - 14), COMPRAS, 189.9, `Laptop ${String(n).padStart(2, "0")}/12`, CREDITO);

  const base = { Moneda: "PEN" as const, LineaCredito: null, DiaCorte: null, DiaPago: null, NumerosAnteriores: [], Cuentas: [] };
  const tarjetas: Tarjeta[] = [
    { ...base, Id: CREDITO, Banco: "BCP", Alias: "LATAM PASS GOLD", Tipo: "C", Ultimos4: "1234", Marca: "VISA", LineaCredito: 5000, DiaCorte: hace(10).getDate(), DiaPago: hace(-6).getDate() },
    { ...base, Id: DEBITO, Banco: "Interbank", Alias: "CUENTA SUELDO", Tipo: "D", Ultimos4: "5678", Marca: "VISA" },
    { ...base, Id: YAPE, Banco: "Yape", Alias: "Personal", Tipo: "B", Ultimos4: null, Marca: null, VinculadaId: DEBITO },
  ];
  const meta = (Id: number, Nombre: string, MontoObjetivo: number, MontoActual: number, meses: number): MetaAhorro =>
    ({ Id, UsuarioId: 0, Nombre, MontoObjetivo, MontoActual, FechaLimite: iso(mes(-meses, 15)), Progreso: Math.round((MontoActual / MontoObjetivo) * 100) });
  const metas = [meta(920001, "Viaje a Cusco", 1800, 1170, 4), meta(920002, "Fondo de emergencia", 5000, 1500, 12)];
  const Descuentos = [{ Nombre: "AFP", Monto: 520 }, { Nombre: "Renta de quinta", Monto: 80 }];
  const boletas: Boleta[] = Array.from({ length: 6 }, (_, m) => ({ Tipo: "M", Mes: iso(mes(m)).slice(0, 7), Ingresos: 4400, Descuentos, Neto: 3800, TransaccionId: null }));
  const plan: PlanMensual = { Sueldo: 4400, Descuentos, IngresoMes: null, Boleta: 3800, Ingreso: 3800, Gasto: 2900 };
  return { transacciones, categorias: [SUELDO, EXTRA, COMIDA, TRANSPORTE, VIVIENDA, SERVICIOS, OCIO, SALUD, COMPRAS], tarjetas, metas, boletas, plan };
}

/** Un almacen nuevo y separado. Lo que no es ficticio (su nombre y sus permisos) se pide como siempre. */
export function clienteEjemplo() {
  const cliente = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, gcTime: Infinity, retry: 1 } } });
  const d = datosEjemplo();
  const buzon = queryClient.getQueryData<Buzon>(["buzon"]);
  const datos: Record<string, unknown> = {
    transacciones: d.transacciones, categorias: d.categorias, tarjetas: d.tarjetas, "metas-ahorro": d.metas, boletas: d.boletas, "plan-mensual": d.plan,
    "estados-tarjeta": { Disponible: true, Tarjetas: { [DEBITO]: { cierres: [{ hasta: iso(new Date()), total: 2154.3 }], pagos: [] } } },
    buzon: { Direccion: null, Enlace: null, UltimaLectura: null, Error: null, Disponible: !!buzon?.Disponible, SinLeer: [], Movimientos: [], Pagos: [] } satisfies Buzon,
  };
  for (const [clave, valor] of Object.entries(datos)) cliente.setQueryData([clave], valor);
  const perfil = queryClient.getQueryData(["perfil"]);
  if (perfil) cliente.setQueryData(["perfil"], perfil);
  return cliente;
}
