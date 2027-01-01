import { describe, expect, it } from "vitest";
import { consumidoSegunEstado, deGuardado, paraGuardar, porPagar, unirEstados } from "./index.js";

const estado = { cierres: [{ hasta: "2026-11-25", total: 2000 }, { hasta: "2026-12-27", total: 1500 }], pagos: [{ Fecha: "2026-11-28", Monto: 800 }] };
const linea = { hasta: "2026-12-27", utilizada: 2300, total: 1500, pagos: [1200, 800] };

describe("estados de cuenta guardados", () => {
  it("van a la base y vuelven iguales", () => {
    const { estado: e, linea: l } = deGuardado(paraGuardar(estado, linea));
    expect(l).toEqual(linea);
    expect(e.cierres.map((c) => [c.hasta, c.total])).toEqual([["2026-11-25", 2000], ["2026-12-27", 1500]]);
    expect(e.pagos).toEqual(estado.pagos);
  });
  it("un estado con linea y sin total no inventa un total", () => {
    const { estado: e, linea: l } = deGuardado(paraGuardar(undefined, { ...linea, total: null }));
    expect([e.cierres, l?.utilizada, l?.total]).toEqual([[], 2300, null]);
  });
  it("lo de un navegador se suma a la base sin repetir; si difieren vale la base", () => {
    const base = paraGuardar({ cierres: [{ hasta: "2026-12-27", total: 1500 }], pagos: [{ Fecha: "2026-11-28", Monto: 800 }] }, undefined);
    const r = unirEstados(base, paraGuardar({ cierres: [{ hasta: "2026-10-25", total: 50 }, { hasta: "2026-12-27", total: 9 }], pagos: [...estado.pagos, { Fecha: "2026-11-30", Monto: 1200 }] }, undefined));
    expect(r.cierres.map((c) => [c.hasta, c.total])).toEqual([["2026-10-25", 50], ["2026-12-27", 1500]]);
    expect(r.pagos).toHaveLength(2);
  });
});

/* El caso real con montos inventados: corte habitual 25, ese mes cerro el 27, y se pago el total al dia siguiente */
describe("cierre distinto al dia de corte", () => {
  const t = { Id: 1, Tipo: "C", DiaCorte: 25, DiaPago: 20 };
  const g = (Fecha: string, Monto: number, Descripcion = "TIENDA") => ({ Fecha, Monto, Descripcion, TarjetaId: 1, categoria: { Tipo: "G" } });
  const lista = [g("2026-12-10", 1300), g("2026-12-20", 200, "MP*EQUIPO 01/06"), g("2026-12-27", 40, "BODEGA"), g("2026-12-28", 1500, "PAGO BANCA MOVIL"), g("2026-12-29", 60)];
  const hoy = new Date(2027, 0, 1);
  it("no queda nada por pagar y lo del dia del cierre pasa al siguiente", () => {
    const r = porPagar(t, lista, hoy, [{ hasta: "2026-12-27", total: 1500 }])!;
    expect(r.proximo).toMatchObject({ total: 1500, pagado: 1500, cierre: new Date(2026, 11, 27), vence: new Date(2027, 0, 20) });
    expect(r.tarde).toBe(40);
    expect(r.siguiente).toMatchObject({ desde: new Date(2026, 11, 28), total: 300 }); // 40 + 60 + cuota 2/6
  });
  it("la deuda total es la linea usada, menos el pago, mas lo nuevo", () => {
    expect(consumidoSegunEstado(t, lista, { hasta: "2026-12-27", utilizada: 2500, total: 1500, pagos: [] }, () => undefined, hoy)).toBe(1060);
  });
});
