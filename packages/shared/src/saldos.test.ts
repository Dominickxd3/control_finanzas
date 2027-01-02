import { describe, expect, it } from "vitest";
import { queCambia, saldoEnCuentas } from "./index.js";

const m = (Fecha: string, Monto: number, TarjetaId: number, Tipo = "G") => ({ Fecha: `${Fecha}T00:00:00.000Z`, Monto, TarjetaId, categoria: { Tipo } });
const debito = { Id: 1, Tipo: "D", Moneda: "PEN" };
const yape = { Id: 2, Tipo: "B", VinculadaId: 1 };

describe("cuanto tiene", () => {
  const estados = { 1: { cierres: [{ hasta: "2026-12-31", total: 1000 }, { hasta: "2026-11-30", total: 50 }] } };
  it("parte del ultimo saldo del banco y sigue con lo registrado despues, tambien por su billetera", () => {
    const movimientos = [m("2026-12-31", 400, 1), m("2027-01-01", 100.1, 1), m("2027-01-02", 20.2, 2), m("2027-01-02", 300, 1, "I"), m("2027-01-02", 70, 9)];
    expect(saldoEnCuentas([debito, yape, { Id: 9, Tipo: "C" }], movimientos, {}, estados)).toEqual({ total: 1179.7, desde: "2026-12-31", sinSaldo: [] });
  });
  it("resta los pagos de tarjeta y lo que guardo en el Wardadito", () => {
    const internos = { 1: [{ Fecha: "2026-12-30", Monto: 999, tipo: "tarjeta" as const }, { Fecha: "2027-01-02", Monto: 200, tipo: "tarjeta" as const }, { Fecha: "2027-01-02", Monto: 50, tipo: "guarda" as const }, { Fecha: "2027-01-02", Monto: 10, tipo: "saca" as const }] };
    expect(saldoEnCuentas([debito], [], internos, estados).total).toBe(760);
  });
  it("suma las billeteras con saldo propio y dice que cuentas faltan", () => {
    const sip = { Id: 3, Tipo: "B", Fondos: 80 };
    expect(saldoEnCuentas([debito, sip], [m("2027-01-01", 30, 3)], {}, {})).toEqual({ total: 50, desde: null, sinSaldo: [1] });
    expect(saldoEnCuentas([debito, yape], [], {}, {})).toEqual({ total: null, desde: null, sinSaldo: [1] });
    expect(saldoEnCuentas([{ ...debito, Moneda: "USD" }], [], {}, estados)).toEqual({ total: null, desde: null, sinSaldo: [] });
  });
});

it("un administrador dentro de otra cuenta registra, pero no toca la clave, las conexiones ni los permisos", () => {
  expect(["/transacciones/importar", "/boletas", "/estados-tarjeta/3", "/buzon/pagos", "/metas-ahorro/1/abonos", "/plan-mensual?x=1"].map(queCambia)).toEqual(["MOVIMIENTO", "BOLETAS", "TARJETAS", "TARJETAS", "METAS", "PLAN"]);
  for (const ruta of ["/auth/clave", "/auth/perfil", "/telegram", "/correo-avisos", "/buzon/leer", "/administracion/usuarios", "/importaciones/plantillas", "/transacciones-x", "/"]) expect(queCambia(ruta), ruta).toBeNull();
});
