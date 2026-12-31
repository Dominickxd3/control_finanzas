import { describe, expect, it } from "vitest";
import { categoriaDeMotivo, porClasificar } from "./clasificar.js";

const cats = ["Alimentacion", "Transporte", "Vivienda", "Servicios", "Ocio", "Salud", "Educacion", "Otros gastos"].map((Nombre, i) => ({ Id: i + 1, Nombre, Tipo: "G" }));
const [comida, transporte, , , , , , otros] = cats;
let id = 0;
const pago = (Monto: number, Descripcion: string, Motivo: string | null = null, categoria = otros, TarjetaId = 5) => ({ Id: ++id, Monto, Descripcion, Motivo, categoria, TarjetaId });

describe("clasificar por motivo", () => {
  it("reconoce lo que se escribe a diario", () => {
    const de = (m: string) => categoriaDeMotivo(m, cats)?.Nombre;
    expect(["Desayuno", "Movilidad mototaxi", "Pago para cancha de fútbol", "reparación de tubería", "Pago de regalo", "ab"].map(de))
      .toEqual(["Alimentacion", "Transporte", "Ocio", "Vivienda", undefined, undefined]);
  });

  it("manda la categoria que la persona ya le puso a ese motivo", () => {
    expect(categoriaDeMotivo("regalo", cats, [pago(5, "UNA DEMO", "Regalo", comida)])).toBe(comida);
  });

  it("junta por motivo y solo supone el de los yapeos parecidos", () => {
    const motos = [1.5, 1.5, 1.5].map((m, i) => pago(m, `PERSONA ${"ABC"[i]}`, i ? "Movilidad mototaxi" : "movilidad mototaxi"));
    const mismoMonto = pago(1.5, "PERSONA D");
    const misma = pago(8, "PERSONA E");
    const lista = [
      ...motos, mismoMonto, pago(10, "PERSONA E", "Almuerzo"), misma, pago(48, "PERSONA F", "Regalo"),
      pago(1.5, "TIENDA DEMO", null, otros, 2), // con otra tarjeta: no es un yapeo
      pago(1.5, "PERSONA G", null, comida), // ya clasificado
      pago(10, "PERSONA H"), // un solo ejemplo de 10 no basta
      pago(-1.5, "PERSONA I"),
    ];
    const r = porClasificar(lista, cats, [5]);
    expect(r).toEqual([
      { Motivo: "movilidad mototaxi", CategoriaId: transporte.Id, Supuesto: false, Ids: motos.map((m) => m.Id), Total: 4.5 },
      { Motivo: "Almuerzo", CategoriaId: comida.Id, Supuesto: false, Ids: [misma.Id + 1], Total: 10 },
      { Motivo: "Regalo", CategoriaId: null, Supuesto: false, Ids: [misma.Id + 2], Total: 48 },
      { Motivo: "movilidad mototaxi", CategoriaId: transporte.Id, Supuesto: true, Ids: [mismoMonto.Id], Total: 1.5 },
      { Motivo: "Almuerzo", CategoriaId: comida.Id, Supuesto: true, Ids: [misma.Id], Total: 8 },
    ]);
  });
});
