import { describe, expect, it } from "vitest";
import type { Linea } from "./documentos.js";
import { pagoFinal, sueldoNeto } from "./neto.js";
import { conciliarBoleta, leerBoleta, plantillaSchema, textoIngreso } from "./planillas.js";

const hoy = new Date(2026, 11, 29);
/** Cada trozo con su lugar: [x, texto]. Los importes van alineados a la derecha en x */
const l = (...t: [number, string][]): Linea => {
  const trozos = t.map(([x, texto]) => { const ancho = texto.length * 5; return /^[\d,.]+$/.test(texto) ? { texto, x: x - ancho, fin: x } : { texto, x, fin: x + ancho }; });
  return { texto: trozos.map((p) => p.texto).join(" "), trozos };
};
type Fila = [nombre: string, monto: string] | null;
const TABLA = { ingresos: [20, 190], descuentos: [210, 380], aportes: [400, 570] } as const;
/** Planilla de tres columnas lado a lado, como la de muchas empresas. Datos inventados */
function planilla({ mes = "NOVIEMBRE 2026", empresa = "EMPRESA DEMO S.A.C.", filas, totales, neto, encabezado }: { mes?: string; empresa?: string; filas: [Fila, Fila, Fila][]; totales: [string, string, string]; neto: string; encabezado?: Linea }): Linea[] {
  const fila = (f: [Fila, Fila, Fila]) => l(...f.flatMap((c, i): [number, string][] => { const [x, fin] = Object.values(TABLA)[i]; return c ? [[x, c[0]], [fin, c[1]]] : []; }));
  return [
    l([200, empresa]), l([180, `BOLETA DE PAGO ${mes}`]), l([20, "Dias laborados: 30"], [300, "AFP: PRIMA"]),
    encabezado ?? l([80, "Ingresos"], [265, "Descuentos"], [425, "Aportes Empleador"]),
    ...filas.map(fila),
    l([20, "Total Ingresos"], [190, totales[0]], [210, "Total Dsctos."], [380, totales[1]], [400, "Total Aportes"], [570, totales[2]]),
    l([210, "Neto a Pagar"], [380, neto]),
  ];
}
const NOVIEMBRE = {
  filas: [
    [["Sueldo Basico", "1,800.00"], ["AFP Aporte Obligatorio", "270.00"], ["EsSalud", "243.00"]],
    [["Bonificacion", "200.00"], ["Tardanza", "15.50"], null],
    [["Vacaciones", "500.00"], ["Anticipo del salario", "700.00"], null],
    [["Feriado Laborado", "120.00"], ["AFP Seguro", "36.99"], null],
    [["Bono Extraordinario", "80.00"], ["Pago de vacaciones", "450.25"], null],
    [null, ["Inasistencia", "60.00"], null],
  ] as [Fila, Fila, Fila][],
  totales: ["2,700.00", "1,532.74", "243.00"] as [string, string, string], neto: "1,167.26",
};

describe("motor de planillas", () => {
  it("distingue descuentos, adelantos y aportes, y cuadra con el neto", () => {
    for (const empresa of ["EMPRESA DEMO S.A.C.", "OTRA DEMO S.A."]) {
      const b = leerBoleta(planilla({ ...NOVIEMBRE, empresa }), hoy);
      expect(b).toMatchObject({ Tipo: "M", Mes: "2026-11", Ingresos: 2700, Neto: 1167.26 });
      expect(b.Descuentos).toEqual([
        { Nombre: "AFP aporte", Monto: 270 }, { Nombre: "Tardanzas", Monto: 15.50 }, { Nombre: "Anticipo de sueldo", Monto: 700, Adelanto: true },
        { Nombre: "AFP seguro", Monto: 36.99 }, { Nombre: "Adelanto de vacaciones", Monto: 450.25, Adelanto: true }, { Nombre: "Faltas", Monto: 60.00 },
      ]);
      expect(sueldoNeto(b.Ingresos!, b.Descuentos)).toBe(2317.51); // todo lo que recibio en el mes
      expect(pagoFinal(b.Ingresos!, b.Descuentos)).toBe(1167.26);
      expect(b.Pagos).toHaveLength(5); // «Vacaciones» pagadas siguen siendo un ingreso
      expect(b.Aportes).toEqual([{ Nombre: "Essalud", Monto: 243.00 }]);
    }
  });
  it("da lo mismo con dos copias, sin columnas reconocibles o con una columna de dias", () => {
    const una = leerBoleta(planilla(NOVIEMBRE), hoy);
    expect(leerBoleta([...planilla(NOVIEMBRE), ...planilla(NOVIEMBRE)], hoy)).toEqual(una);
    // Sin titulos: «Pago de vacaciones» es lo unico que completa el total
    const sinTitulos = leerBoleta(planilla({ ...NOVIEMBRE, encabezado: l([20, "Detalle"]) }), hoy);
    expect([...sinTitulos.Descuentos].sort((a, b) => a.Monto - b.Monto)).toEqual([...una.Descuentos].sort((a, b) => a.Monto - b.Monto));
    const dias = NOVIEMBRE.filas.map(([a, b, c]): [Fila, Fila, Fila] => [a && [`${a[0]} 30.00`, a[1]], b, c]);
    expect(leerBoleta(planilla({ ...NOVIEMBRE, filas: dias }), hoy).Descuentos).toEqual(una.Descuentos);
  });
  it("un solo concepto por linea y el importe en su columna", () => {
    const fila = (n: string, x: number, v: string) => l([20, n], [x, v]);
    const b = leerBoleta([
      l([180, "BOLETA DE PAGO OCTUBRE 2026"]), l([20, "Concepto"], [250, "Ingresos"], [350, "Descuentos"], [450, "Aportes del Empleador"]),
      fila("Sueldo basico", 290, "2,000.00"), fila("Vacaciones", 290, "300.00"), fila("Vacaciones", 400, "240.00"), fila("ONP", 400, "260.00"), fila("Cuota gimnasio", 400, "40.00"), fila("EsSalud", 550, "207.00"),
      l([20, "TOTALES"], [290, "2,300.00"], [400, "540.00"], [550, "207.00"]), l([20, "NETO A PAGAR"], [400, "1,760.00"]),
    ], hoy);
    expect(b).toMatchObject({ Ingresos: 2300, Neto: 1760, Aportes: [{ Nombre: "Essalud", Monto: 207 }] });
    expect(b.Descuentos).toEqual([{ Nombre: "Adelanto de vacaciones", Monto: 240.00, Adelanto: true }, { Nombre: "ONP", Monto: 260 }, { Nombre: "Cuota gimnasio", Monto: 40 }]);
  });
  it("dos descuentos del mismo monto son dos", () => {
    const b = leerBoleta(planilla({
      mes: "AGOSTO 2026", totales: ["2,000.00", "370.40", "180.00"], neto: "1,629.60",
      filas: [[["Sueldo Basico", "2,000.00"], ["ONP", "260.00"], ["EsSalud", "180.00"]], [null, ["Inasistencia", "55.20"], null], [null, ["Inasistencia", "55.20"], null]],
    }), hoy);
    expect(b.Descuentos).toEqual([{ Nombre: "ONP", Monto: 260 }, { Nombre: "Faltas", Monto: 110.4 }]);
  });
  it("lo que no reconoce se muestra y los centimos se dicen", () => {
    const con = (monto: string, total: string, neto: string) => leerBoleta(planilla({ totales: ["2,000.00", total, "0.00"], neto, filas: [[["Sueldo Basico", "2,000.00"], ["ONP", monto], null]] }), hoy).Descuentos;
    expect(con("260.00", "300.00", "1,700.00")).toEqual([{ Nombre: "ONP", Monto: 260 }, { Nombre: "Sin identificar", Monto: 40 }]);
    expect(con("259.99", "260.00", "1,740.00")).toEqual([{ Nombre: "ONP", Monto: 259.99 }, { Nombre: "Redondeo", Monto: 0.01 }]);
  });
  it("la plantilla de una empresa manda sobre el diccionario", () => {
    const hoja = ["EMPRESA DEMO S.A.C.", "BOLETA DE PAGO OCTUBRE 2026", "DESCUENTOS", "VALE 500.00", "TOTAL INGRESOS 2,000.00 TOTAL DESCUENTOS 500.00 NETO A PAGAR 1,500.00"].map((t) => l([0, t]));
    const plantilla = { Empresa: "Empresa demo", Detecta: "Empresa Demo S.A.C.", Conceptos: [{ Busca: "vále", Nombre: "Anticipo de sueldo", Adelanto: true as const }] };
    expect(leerBoleta(hoja, hoy).Descuentos).toEqual([{ Nombre: "Vale", Monto: 500 }]);
    expect(leerBoleta(hoja, hoy, [plantilla])).toMatchObject({ Empresa: "Empresa demo", Descuentos: [{ Nombre: "Anticipo de sueldo", Monto: 500, Adelanto: true }] });
    expect(plantillaSchema.safeParse({ ...plantilla, Detecta: "(..)" }).success).toBe(false);
  });
  it("un prestamo no es un adelanto", () => {
    const b = leerBoleta(["BOLETA DE PAGO OCTUBRE 2026", "PRESTAMO 100.00", "ADELANTO DE HABERES 500.00", "TOTAL INGRESOS 2,000.00 TOTAL DESCUENTOS 600.00 NETO A PAGAR 1,400.00"].map((t) => l([0, t])), hoy);
    expect(b.Descuentos).toEqual([{ Nombre: "Préstamo", Monto: 100 }, { Nombre: "Anticipo de sueldo", Monto: 500, Adelanto: true }]);
  });
});

describe("depositos de la boleta", () => {
  const b = { Mes: "2026-11", Ingresos: 2700, Descuentos: leerBoleta(planilla(NOVIEMBRE), hoy).Descuentos };
  const ingreso = (Id: number, Monto: number, Fecha: string, Descripcion = "ABONO", Tipo = "I") => ({ Id, Monto, Fecha, Descripcion, categoria: { Tipo } });
  it("reconoce los tres sin duplicarlos", () => {
    const movs = [ingreso(1, 700, "2026-11-15"), ingreso(2, 450.25, "2026-11-03"), ingreso(3, 1167.26, "2026-12-01"), ingreso(4, 90, "2026-11-20"), ingreso(5, 700, "2026-11-15", "TIENDA", "G"), ingreso(6, 700, "2026-08-15")];
    const r = conciliarBoleta(b, movs);
    expect([...r.adelantos, r.final].map((p) => p.coinciden.map((m) => m.Id))).toEqual([[1], [2], [3]]);
    expect(r.otros.map((m) => m.Id)).toEqual([4, 6]);
    expect(conciliarBoleta(b, movs, 3).final.coinciden).toEqual([]); // el que ya es suyo no es otro
  });
  it("con varios posibles los dice todos y prefiere el que registro la boleta", () => {
    const movs = [ingreso(1, 700, "2026-11-10"), ingreso(2, 700, "2026-11-15")];
    expect(conciliarBoleta(b, movs).adelantos[0].coinciden).toHaveLength(2);
    expect(conciliarBoleta(b, [...movs, ingreso(3, 700, "2026-11-15", textoIngreso("Anticipo de sueldo", "2026-11"))]).adelantos[0].coinciden.map((m) => m.Id)).toEqual([3]);
  });
});
