import { describe, expect, it } from "vitest";
import { leerBoleta, leerEstado, sugerirCategoria, yaRegistrados, type Linea } from "./documentos.js";

const hoy = new Date(2026, 11, 29);
/** "texto@x" separados por | ; sin @ es una sola pieza */
const l = (s: string): Linea => {
  const trozos = s.split("|").map((t) => {
    const [texto, fin = "0"] = t.split("@");
    return { texto, x: Number(fin) - 20, fin: Number(fin) };
  });
  return { texto: trozos.map((t) => t.texto).join(" "), trozos };
};

describe("estado de cuenta", () => {
  it("lee fechas y montos en los formatos habituales", () => {
    const { consumos, ultimos4 } = leerEstado([
      "TARJETA VISA 4557 **** **** 0937", "12DIC 11DIC PLAZA VEA LIMA 1,045.90", "13-Dic-26 UBER TRIP S/ 18.50",
      "14/12/2026 NETFLIX.COM US$ 12.99", "03/01 TIENDA 02/06 200.00", "15 DIC PAGO DE TARJETA GRACIAS 500.00-",
      "16DIC SEGURO DESGRAVAMEN 9.90", "SALDO ANTERIOR 900.00", "20 DIC SALDO 20.00", "31/02 INVALIDA 5.00",
    ].map(l), hoy);
    expect(ultimos4).toBe("0937");
    expect(consumos.map((c) => [c.Fecha, c.Descripcion, c.Monto, c.Moneda, c.tipo, c.cuota])).toEqual([
      ["2026-12-11", "PLAZA VEA LIMA", 1045.9, "PEN", "compra", null],
      ["2026-12-13", "UBER TRIP", 18.5, "PEN", "compra", null],
      ["2026-12-14", "NETFLIX.COM", 12.99, "USD", "compra", null],
      ["2026-01-03", "TIENDA 02/06", 200, "PEN", "compra", "2/6"],
      ["2026-12-15", "PAGO DE TARJETA GRACIAS", 500, "PEN", "abono", null],
      ["2026-12-16", "SEGURO DESGRAVAMEN", 9.9, "PEN", "cargo", null],
    ]);
  });
  it("usa las columnas: dolares, abonos y nunca el saldo", () => {
    const uno = leerEstado(["Fecha@50|Detalle@200|Soles@400|Dólares@500", "12DIC@50|SPOTIFY@200|7.50@500", "12DIC@50|TAMBO@200|8.00@400"].map(l), hoy);
    expect(uno.consumos.map((c) => c.Moneda)).toEqual(["USD", "PEN"]);
    const dos = leerEstado(["Fecha@50|Cargos@300|Abonos@400|Saldo@500", "12DIC@50|WONG@200|30.00@300|970.00@500", "13DIC@50|SUELDO@200|1479.00@400|2449.00@500"].map(l), hoy);
    expect(dos.consumos.map((c) => [c.Monto, c.tipo])).toEqual([[30, "compra"], [1479, "abono"]]);
  });
  it("sugiere la categoria y detecta lo ya registrado una sola vez", () => {
    const cats = [{ Nombre: "Alimentacion", Tipo: "G" }, { Nombre: "Otros gastos", Tipo: "G" }];
    expect(sugerirCategoria("Plaza Vea Lima", cats)?.Nombre).toBe("Alimentacion");
    expect(sugerirCategoria("UBER TRIP", cats)?.Nombre).toBe("Otros gastos"); // sin categoria Transporte
    const todas = ["Alimentacion", "Transporte", "Servicios", "Ocio", "Otros gastos"].map((Nombre) => ({ Nombre, Tipo: "G" }));
    const de = (s: string, historial?: Parameters<typeof sugerirCategoria>[2]) => sugerirCategoria(s, todas, historial)?.Nombre;
    expect(["METRO SAN MIGUEL", "METROPOLITANO RECARGA", "WIN PERU", "COMERCIAL XYZ"].map((s) => de(s))).toEqual(["Alimentacion", "Transporte", "Servicios", "Otros gastos"]);
    // Recuerda lo que el usuario eligio antes para ese comercio, aunque cambie el numero de local
    const antes = (Nombre: string, Fecha: string) => ({ Descripcion: "Comercial XYZ 012", Fecha, categoria: { Nombre, Tipo: "G" } });
    expect(de("COMERCIAL XYZ 345", [antes("Ocio", "2026-10-01"), antes("Servicios", "2026-11-01")])).toBe("Servicios");
    const { consumos } = leerEstado(["12DIC TAMBO 8.00", "12DIC TAMBO 8.00", "01DIC TAMBO 8.00"].map(l), hoy);
    expect([...yaRegistrados(consumos, [{ Monto: 8, Fecha: "2026-12-14T00:00:00.000Z", categoria: { Tipo: "G" } }])]).toEqual([0]);
  });
});

describe("boleta", () => {
  it("separa los descuentos del trabajador de los aportes de la empresa", () => {
    const hoja = [
      "BOLETA DE PAGO - NOVIEMBRE 2026", "Fecha de ingreso 01/03/2024", "SUELDO BASICO 1,700.00 APORTE OBLIGATORIO 10% 170.00 ESSALUD 153.00",
      "COMISION SOBRE FLUJO 1.55 % 26.35", "PRIMA DE SEGURO 1.37% 23.29", "PRESTAMO 100.00", "DIAS FALTAS 0",
    ];
    const b = leerBoleta([...hoja, "TOTAL INGRESOS 1,700.00 TOTAL DESCUENTOS 329.64 NETO A PAGAR 1,370.36", ...hoja].map(l), hoy);
    expect(b).toEqual({
      Mes: "2026-11", Ingresos: 1700, Neto: 1370.36,
      Descuentos: [
        { Nombre: "AFP aporte", Monto: 170 }, { Nombre: "AFP comisión", Monto: 26.35 }, { Nombre: "AFP seguro", Monto: 23.29 },
        { Nombre: "Préstamo", Monto: 100 }, { Nombre: "Otros descuentos", Monto: 10 },
      ],
    });
  });
  it("respeta las secciones: canasta, aportes del trabajador y de la empresa", () => {
    const b = leerBoleta([
      "REGIMEN SPP Integra", "SUELDO BÁSICO 2,000.00", "PLANILLA MES: 12 - 2026 - Del 01 Diciembre 2026 al 31 Diciembre 2026", "CONCEPTO MOVIM. INGRESOS S/ DESCUENTOS",
      "01 Ingresos", "SUELDO BASICO 31 DIAS 2,000.00", "CANASTA NAVIDEÑA 100.00", "02 Descuentos", "CANASTA NAVIDEÑA 100.00",
      "03 Aportes del Trabajador", "SPP - APORTE OBLIGATORIO 200.00", "PRIMA DE SEGURO AFP 27.40",
      "IMPORTE TOTAL 2,100.00 327.40", "TOTAL A PAGAR: S/. 1,772.60", "04 Aportes del Empleador", "ESSALUD: 180.00", "SEGURO VIDA LEY: 4.00",
    ].map(l), hoy);
    expect(b).toEqual({
      Mes: "2026-12", Ingresos: 2100, Neto: 1772.6,
      Descuentos: [{ Nombre: "Canasta navideña", Monto: 100 }, { Nombre: "AFP aporte", Monto: 200 }, { Nombre: "AFP seguro", Monto: 27.4 }],
    });
  });
  it("lee los totales en cuadro y no inventa si no encuentra nada", () => {
    expect(leerBoleta(["Periodo: 12/2026", "ONP 221.00", "Total ingresos Total descuentos Neto a pagar", "1,700.00 221.00 1,479.00"].map(l), hoy))
      .toEqual({ Mes: "2026-12", Ingresos: 1700, Neto: 1479, Descuentos: [{ Nombre: "ONP", Monto: 221 }] });
    expect(leerBoleta([l("Hola")], hoy)).toEqual({ Mes: null, Ingresos: null, Neto: null, Descuentos: [] });
  });
});
