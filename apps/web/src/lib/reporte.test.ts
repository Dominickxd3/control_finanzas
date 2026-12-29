import { describe, expect, it } from "vitest";
import { periodoAnterior, porTiempo, type FilaReporte } from "./reporte";

const g = (fecha: string, monto: number, categoria = "Ocio"): FilaReporte => ({ fecha, monto, categoria, descripcion: "", tipo: "Gasto", medio: "" });

describe("reporte", () => {
  it("compara con el mismo tramo anterior", () => {
    expect(periodoAnterior("2026-11-01", "2026-11-30", "2026-12-29")).toEqual(["2026-10-01", "2026-10-31"]);
    expect(periodoAnterior("2026-12-01", "2026-12-31", "2026-12-29")).toEqual(["2026-11-01", "2026-11-29"]);
    expect(periodoAnterior("2027-03-01", "2027-03-31", "2027-03-30")).toEqual(["2027-02-01", "2027-02-28"]);
    expect(periodoAnterior("2026-01-01", "2026-12-31", "2026-12-29")).toEqual(["2025-01-01", "2025-12-29"]);
    expect(periodoAnterior("2026-11-10", "2026-11-19", "2026-12-29")).toEqual(["2026-10-31", "2026-11-09"]);
  });
  it("agrupa por dia o por mes sin perder dinero", () => {
    const dias = porTiempo([g("2026-11-05", 10), g("2026-11-05", 5.5, "Salud"), g("2026-11-30", 1)], "2026-11-01", "2026-11-30");
    expect(dias).toHaveLength(30);
    expect(dias[4]).toMatchObject({ clave: "2026-11-05", total: 15.5, partes: [{ nombre: "Ocio" }, { nombre: "Salud" }] });
    const meses = porTiempo([g("2026-11-05", 10), g("2026-02-28", 4)], "2026-01-01", "2026-12-31");
    expect(meses.map((m) => m.total)).toEqual([0, 4, 0, 0, 0, 0, 0, 0, 0, 0, 10, 0]);
  });
});
