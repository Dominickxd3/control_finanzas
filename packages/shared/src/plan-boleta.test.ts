import { expect, it } from "vitest";
import { planDeBoletas, sueldoNeto } from "./index.js";

const b = (Ingresos: number, ...d: [string, number, true?][]) => ({ Ingresos, Descuentos: d.map(([Nombre, Monto, Adelanto]) => ({ Nombre, Monto, ...(Adelanto ? { Adelanto } : {}) })) });
const neto = (p: ReturnType<typeof planDeBoletas>) => sueldoNeto(p!.Sueldo, p!.Descuentos);

it("promedia todos los meses, y el neto es el promedio exacto de lo que recibio", () => {
  const meses = [b(2000, ["AFP aporte", 200], ["Tardanzas", 30]), b(2500.55, ["AFP APORTE", 250.05], ["Anticipo", 500, true]), b(1800, ["AFP aporte", 180], ["Faltas", 70.01])];
  const p = planDeBoletas(meses)!;
  expect(p).toEqual({ Sueldo: 2100.18, Descuentos: [{ Nombre: "AFP aporte", Monto: 210.02 }, { Nombre: "Otros descuentos", Monto: 33.33 }] });
  expect(neto(p)).toBeCloseTo((1770 + 2250.5 + 1549.99) / 3, 2);
});
it("una sola boleta queda igual; sin boletas o sin neto no propone nada", () => {
  expect(planDeBoletas([b(1700, ["AFP", 221])])).toEqual({ Sueldo: 1700, Descuentos: [{ Nombre: "AFP", Monto: 221 }] });
  expect(planDeBoletas([b(1700)])).toEqual({ Sueldo: 1700, Descuentos: [] });
  expect([planDeBoletas([]), planDeBoletas([b(100, ["AFP", 100])])]).toEqual([null, null]);
});
it("nunca pasa de los diez descuentos que admite el plan", () => {
  const p = planDeBoletas([b(2000, ...Array.from({ length: 14 }, (_, i): [string, number] => [`D${i}`, 10.1]))]);
  expect([p!.Descuentos.length, neto(p)]).toEqual([10, 1858.6]);
});
