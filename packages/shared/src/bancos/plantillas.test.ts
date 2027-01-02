import { describe, expect, it } from "vitest";
import { esquemaPlantilla, extraerCamposPlantilla, puntuarPlantilla, reconocerEstadoBancario } from "./plantillas.js";
import type { Linea } from "../documentos.js";

const filas = (...xs: string[]): Linea[] => xs.map((texto) => ({ texto, trozos: [{ texto, x: 0, fin: 200 }] }));
const bcp = filas(
  "Estado de Cuenta Tarjeta Visa",
  "Ciclo de Facturación",
  "Número de tarjeta Del Al (día de cierre)",
  "4000-00XX-XXXX-0001 26/11/26 27/12/26",
  "Fecha límite de pago",
  "20/01/27",
  "Línea de crédito S/ - Línea utilizada S/ = Crédito disponible S/",
  "5,000 2,000.00 3,000.00",
  "Pagos",
  "Pago mínimo S/ Pago total S/",
  "90.00 1,234.56",
  "MONTO TOTAL FACTURADO 1,234.56",
);

describe("plantillas bancarias deterministas", () => {
  it("reconoce la estructura real de encabezados de BCP Visa sin necesitar la palabra BCP", () => {
    const r = reconocerEstadoBancario(bcp);
    expect(r.plantilla?.id).toBe("bcp-visa-2026-v2");
    expect(r.puntuacion).toBe(100);
    expect(r.requiereRevision).toBe(true); // reconoce resumen, pero no hay tabla ni validación real
    expect(r.resumenValido).toBe(true);
    expect(Object.fromEntries(Object.entries(r.campos).map(([k, v]) => [k, v.valor]))).toEqual({
      lineaCredito: 5000,
      lineaUtilizada: 2000,
      creditoDisponible: 3000,
      pagoMinimo: 90.00,
      pagoTotal: 1234.56,
      fechaVencimiento: "2027-01-20",
      fechaCierre: "2026-12-27",
      fechaInicio: "2026-11-26",
    });
  });

  it("rechaza documentos que sólo coinciden en palabras aisladas", () => {
    const r = reconocerEstadoBancario(filas("VISA", "Pago total 100.00", "Fecha límite de pago 20/01/27"));
    expect(r.plantilla).toBeNull();
    expect(r.requiereRevision).toBe(true);
  });

  it("rechaza PDFs de ahorro aunque compartan palabras de tarjeta", () => {
    const r = reconocerEstadoBancario([...bcp, ...filas("Estado de Cuenta de Ahorros")]);
    expect(r.plantilla).toBeNull();
  });

  it("detecta diferencias matemáticas sin aceptar el resultado como verificado", () => {
    const cambiado = bcp.map((l) => ({ ...l, texto: l.texto.replace("3,000.00", "2,000.00") }));
    const r = reconocerEstadoBancario(cambiado);
    expect(r.plantilla).not.toBeNull();
    expect(r.requiereRevision).toBe(true);
    expect(r.observaciones.some((s) => s.includes("línea total"))).toBe(true);
  });

  it("no inventa un pago total si falta el dato", () => {
    const r = reconocerEstadoBancario(bcp.filter((l) => !l.texto.includes("1,234.56")));
    expect(r.requiereRevision).toBe(true);
    expect(r.observaciones.some((s) => s.includes("pago total"))).toBe(true);
  });

  it("valida plantilla JSON antes de cargarla", () => {
    const r = reconocerEstadoBancario(bcp);
    const plantilla = esquemaPlantilla.parse(r.plantilla);
    expect(puntuarPlantilla(bcp, plantilla)).toBe(100);
    expect(extraerCamposPlantilla(bcp, plantilla).pagoTotal.valor).toBe(1234.56);
    expect(() => esquemaPlantilla.parse({ ...plantilla, id: "../peligro" })).toThrow();
  });

  it("evita clasificar automáticamente plantillas empatadas", () => {
    const p = reconocerEstadoBancario(bcp).plantilla!;
    const r = reconocerEstadoBancario(bcp, [p, { ...p, id: "otra-plantilla" }]);
    expect(r.plantilla).toBeNull();
    expect(r.requiereRevision).toBe(true);
  });
});
