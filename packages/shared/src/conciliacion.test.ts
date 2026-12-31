import { describe, expect, it } from "vitest";
import { deudaDelMes, internosDe, pagosDeCuentas, pagosDeTarjeta, reemplazarFechas, salidaDelPago, type EstadosTarjeta, type MovimientoInterno, unirAnotados } from "./conciliacion.js";
import { leerEstado, type Linea } from "./documentos.js";

const l = (s: string): Linea => {
  const trozos = s.split("|").map((t) => { const [texto, fin = "0"] = t.split("@"); return { texto, x: Number(fin) - 20, fin: Number(fin) }; });
  return { texto: trozos.map((t) => t.texto).join(" "), trozos };
};
const p = (Fecha: string, Monto: number, tipo: MovimientoInterno["tipo"] = "tarjeta", tarjetaId?: number): MovimientoInterno => ({ Fecha, Monto, tipo, ...(tarjetaId ? { tarjetaId } : {}) });

describe("conciliacion", () => {
  it("lee del estado de ahorros lo que guardo, lo que saco y lo que pago", () => {
    const { consumos } = leerEstado(["Fecha de corte: 31/08/2026", "FECHA@72|DESCRIPCION@221|CARGOS / DEBE@387|ABONOS / HABER@533", "10AGO@73|WARDA@159|*@289|300.00@426", "27AGO@73|WARDA@159|*@289|900.00@562", "28AGO@73|PAG.T.PROP.VISA.BM@253|1,000.00@426", "28AGO@73|TAMBO@200|5.00@426"].map(l), new Date(2026, 11, 30), true);
    expect(internosDe(consumos)).toEqual([p("2026-08-10", 300, "guarda"), p("2026-08-27", 900, "saca"), p("2026-08-28", 1000)]);
  });
  const estados: Record<number, EstadosTarjeta> = { 1: { cierres: [{ hasta: "2026-08-25", total: 1000.5 }], pagos: [{ Fecha: "2026-08-28", Monto: 1000 }, { Fecha: "2026-09-02", Monto: 50 }] }, 2: { cierres: [], pagos: [{ Fecha: "2026-09-02", Monto: 50 }] } };
  const internos = { 9: [p("2026-08-10", 700, "saca"), p("2026-08-27", 900, "saca"), p("2026-08-28", 1000), p("2026-09-02", 50), p("2026-09-05", 80, "tarjeta", 2)] };
  it("reconoce la tarjeta por fecha y monto, y no adivina si hay dos posibles", () => {
    const r = pagosDeCuentas(internos, estados);
    expect(r.map((x) => [x.Monto, x.destino, x.wardadito])).toEqual([[1000, 1, 900], [50, null, 0], [80, 2, 0]]);
    expect(pagosDeTarjeta(1, r, estados)).toMatchObject([{ Monto: 1000, cuentaId: 9, wardadito: 900 }, { Monto: 50, wardadito: 0 }]);
    expect(pagosDeTarjeta(2, r, estados).map((x) => x.Monto)).toEqual([50, 80]);
  });
  it("compara lo que debia al cierre con lo pagado hasta el siguiente", () => {
    const t = { Id: 1, DiaCorte: 25 };
    const pagos = pagosDeTarjeta(1, pagosDeCuentas(internos, estados), estados);
    const movs = [{ Fecha: "2026-09-10", Monto: 40, TarjetaId: 1, categoria: { Tipo: "G" } }];
    expect(deudaDelMes(t, "2026-08", estados[1], pagos, movs, new Date(2026, 11, 30))).toMatchObject({ debia: 1000.5, delBanco: true, pagado: 1050, falta: -49.5, incompleto: false });
    expect(deudaDelMes(t, "2026-08", { cierres: [], pagos: [] }, pagos, [], new Date(2026, 11, 30))).toMatchObject({ debia: 0, incompleto: true }); // sin su estado no se sabe cuanto debia
    expect(deudaDelMes(t, "2026-09", estados[1], pagos, movs, new Date(2026, 11, 30))).toMatchObject({ debia: 40, delBanco: false, pagado: 0, falta: 40 });
    expect(deudaDelMes(t, "2026-12", estados[1], pagos, movs, new Date(2026, 11, 20))).toBeNull();
  });
  it("volver a subir el archivo no duplica ni olvida la tarjeta elegida", () => {
    const previos = [p("2026-07-01", 5), p("2026-08-10", 50, "tarjeta", 2), p("2026-08-11", 9, "saca")];
    expect(reemplazarFechas(previos, [p("2026-08-10", 50), p("2026-08-10", 50)], "2026-08-01", "2026-08-31")).toEqual([p("2026-07-01", 5), p("2026-08-10", 50, "tarjeta", 2), p("2026-08-10", 50)]);
  });
  it("encuentra de que cuenta salio un pago de la tarjeta, sin tomar el de otra", () => {
    const deCuentas = pagosDeCuentas({ 9: [p("2026-11-28", 100, "tarjeta", 2), p("2026-11-30", 100), p("2026-12-20", 100)] }, {});
    expect(salidaDelPago({ Fecha: "2026-11-29", Monto: 100 }, 1, deCuentas)).toMatchObject({ cuentaId: 9, Fecha: "2026-11-30" });
    expect(salidaDelPago({ Fecha: "2026-11-29", Monto: 100 }, 2, deCuentas)?.Fecha).toBe("2026-11-28");
    expect(salidaDelPago({ Fecha: "2026-12-10", Monto: 100 }, 1, deCuentas)).toBeUndefined();
    expect(salidaDelPago({ Fecha: "2026-11-29", Monto: 99 }, 1, deCuentas)).toBeUndefined();
  });
});

describe("pagos anotados a mano", () => {
  const anotado = (CuentaId: number | null, Fecha = "2026-12-28", TarjetaId = 1) => ({ Id: 1, TarjetaId, CuentaId, Fecha, Monto: 200 });
  const nuevo = { Fecha: "2026-12-28", Monto: 200, tipo: "tarjeta" as const, tarjetaId: 1, porCorreo: true };
  it("salen de la cuenta que se eligio, o quedan sin cuenta", () => {
    expect(unirAnotados({}, [anotado(9)])).toEqual({ 9: [nuevo] });
    expect(unirAnotados({}, [anotado(null)])).toEqual({ 0: [nuevo] });
  });
  it("no se repiten con el aviso del banco ni con el estado de cuenta", () => {
    const banco = { Fecha: "2026-12-29", Hora: "19:00", Monto: 200, tipo: "tarjeta" as const };
    expect(unirAnotados({ 9: [banco] }, [anotado(9)])).toEqual({ 9: [{ ...banco, tarjetaId: 1, porCorreo: true }] });
    expect(unirAnotados({ 9: [banco] }, [anotado(null)])[0]).toBeUndefined();
    // El correo no decia de que cuenta: vale la que eligio la persona
    expect(unirAnotados({ 0: [{ ...banco, tarjetaId: 1 }] }, [anotado(9)])).toEqual({ 0: [], 9: [{ ...banco, tarjetaId: 1, porCorreo: true }] });
  });
  it("dos pagos iguales, otra tarjeta u otro dia son pagos distintos", () => {
    expect(unirAnotados({}, [anotado(9), { ...anotado(9), Id: 2 }])[9]).toHaveLength(2);
    expect(unirAnotados({ 9: [{ ...nuevo, tarjetaId: 2 }] }, [anotado(9)])[9]).toHaveLength(2);
    expect(unirAnotados({ 9: [nuevo] }, [anotado(9, "2026-12-20")])[9]).toHaveLength(2);
  });
});
