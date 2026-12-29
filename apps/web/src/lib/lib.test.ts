import { describe, expect, it } from "vitest";
import { aliasSinBanco, colorBanco, disenoTarjeta, fondoTarjeta, productoDe } from "./bancos";
import { iconoCategoria } from "./categorias";
import { armarReporte } from "./reporte";
import { leerSSE } from "./events";
import { formatDate, formatMoney, toDateInputValue } from "./format";
import { calcularAvisos, resumenMes } from "./plan";
import type { MetaAhorro, Tarjeta, Transaccion } from "./types";
import { rango, variacion } from "./periodo";

describe("formato", () => {
  it("no corre las fechas un dia", () => {
    expect(toDateInputValue("2026-12-01T00:00:00.000Z")).toBe("2026-12-01");
    expect(formatDate("2026-12-31")).toContain("31");
  });
  it("formatea soles", () => expect(formatMoney(1234.5)).toBe("S/ 1,234.50"));
});

describe("reporte", () => {
  const tx = (Id: number, Fecha: string, Monto: number, Tipo: "I" | "G", Nombre: string, TarjetaId: number | null = null) =>
    ({ Id, UsuarioId: 1, CategoriaId: 1, Monto, Fecha: `${Fecha}T00:00:00.000Z`, Descripcion: null, TarjetaId, categoria: { Id: 1, Nombre, Tipo, Icono: null, Color: null } }) as Transaccion;
  it("suma solo el periodo, con sus dos extremos, por categoria y medio de pago", () => {
    const r = armarReporte([
      tx(1, "2026-11-30", 999, "G", "Comida"), tx(2, "2026-12-01", 0.1, "G", "Comida", 7), tx(3, "2026-12-31", 0.2, "G", "Comida"),
      tx(4, "2026-12-15", 100, "I", "Sueldo"), tx(5, "2026-12-15", 50, "G", "Casa", 99), tx(6, "2027-01-01", 999, "I", "Sueldo"),
    ], [{ Id: 7, Banco: "BCP", Alias: "ORO", Ultimos4: "1111" } as Tarjeta], "2026-12-01", "2026-12-31");
    expect([r.ingresos, r.gastos, r.balance, r.filas.length]).toEqual([100, 50.3, 49.7, 4]);
    expect(r.categorias).toEqual([{ nombre: "Casa", total: 50, cuantos: 1 }, { nombre: "Comida", total: 0.3, cuantos: 2 }]);
    expect(r.medios.map((m) => m.total)).toEqual([50.2, 0.1]); // la tarjeta 99 ya no existe
  });
});

describe("leerSSE", () => {
  it("ignora latidos y conserva mensajes incompletos", () => {
    const r = leerSSE('event: ping\ndata: {}\n\ndata: {"recurso":"tarjetas"}\n\ndata: {"recu');
    expect(r).toEqual({ recursos: ["tarjetas"], resto: 'data: {"recu' });
  });
});

describe("colorBanco", () => {
  it("reconoce el banco sin importar mayusculas ni tildes", () => {
    expect(colorBanco("BBVA Perú")).toBe("#004481");
    expect(colorBanco("Banco de Crédito")).toBe(colorBanco("bcp"));
  });
  it("da un color estable a bancos no listados", () => expect(colorBanco("Caja Sur")).toBe(colorBanco("caja sur ")));
});

describe("aspecto de la tarjeta", () => {
  it("el nivel del alias manda sobre el color del banco", () => {
    expect(fondoTarjeta("BCP", "BCP LATAM PASS GOLD")).toEqual(fondoTarjeta("BBVA", "Oro"));
    expect(fondoTarjeta("BCP", "Diaria")[0]).toBe(colorBanco("BCP"));
    expect(fondoTarjeta("BCP", "Goldman")[0]).toBe(colorBanco("BCP"));
  });
  it("reconoce el producto y no confunde otros bancos ni palabras parecidas", () => {
    expect(disenoTarjeta("BCP", "LIGHT").dibujo).toBe("plumas");
    expect(disenoTarjeta("BCP", "IO")).toEqual(disenoTarjeta("iO", "Diaria"));
    expect(disenoTarjeta("BCP", "Qore Oro")).not.toEqual(disenoTarjeta("BCP", "Qore"));
    expect(productoDe("BCP", "LATAM PASS GOLD")?.nombre).toBe("LATAM PASS ORO");
    expect(productoDe("Interbank", "American Express Gold")?.nombre).toBe("AMEX GOLD");
    expect(productoDe("Interbank", "Oro")?.nombre).toBe("ORO");
    expect(productoDe("BBVA Perú", "Bfree")?.nombre).toBe("BFREE");
    // El mismo nombre cambia segun sea credito o debito
    expect(productoDe("BCP", "LATAM PASS", "D")?.nombre).toBe("LATAM PASS");
    expect(disenoTarjeta("BCP", "Oro", "D")).not.toEqual(disenoTarjeta("BCP", "Oro"));
    expect(productoDe("Scotiabank", "DEBITO VERDE", "D")?.nombre).toBe("DEBITO VERDE");
    expect(productoDe("BBVA", "Azul", "D")?.nombre).toBe("DEBITO"); // solo tiene una de debito
    expect(productoDe("SIP", "Débito", "D")?.diseno?.dibujo).toBe("punto");
    for (const [banco, alias] of [["BBVA", "Light"], ["BCP", "Viaje a Rio"], ["BCP", "Ahorros"]]) {
      expect(disenoTarjeta(banco, alias)).toEqual({ fondo: fondoTarjeta(banco, alias), dibujo: "ondas" });
    }
  });
  it("no repite el banco en el alias", () => {
    expect(aliasSinBanco("BCP", "BCP LATAM PASS GOLD")).toBe("LATAM PASS GOLD");
    expect(aliasSinBanco("BCP", "BCP")).toBe("BCP");
  });
});

describe("iconoCategoria", () => {
  const icono = (Icono: string | null, Nombre: string) => iconoCategoria({ Icono, Nombre });
  const generico = icono(null, "Algo nuevo");
  it("cubre las claves de schema.sql", () => {
    for (const c of ["sueldo", "freelance", "inversiones", "otros", "comida", "transporte", "casa", "servicios", "ocio", "salud", "educacion"])
      expect(icono(c, "x"), c).not.toBe(generico);
  });
  it("sin clave usa el nombre, con o sin tilde", () => expect(icono(null, "Educación")).toBe(icono("educacion", "x")));
});

describe("plan del mes y avisos", () => {
  const hoy = new Date(2026, 11, 28, 15);
  const mov = (Tipo: "I" | "G", Monto: number, Fecha = "2026-12-10") => ({ Monto, Fecha, categoria: { Tipo } }) as Transaccion;
  const ids = (d: Parameters<typeof calcularAvisos>[0], f = hoy) => calcularAvisos(d, f).map((a) => a.id);
  const plan = { Ingreso: 3000, Gasto: 1000 };

  it("suma solo el mes en curso", () =>
    expect(resumenMes([mov("I", 100), mov("G", 40), mov("G", 9, "2026-11-30"), mov("G", 9, "2025-12-10")], hoy)).toEqual({ ingresos: 100, gastos: 40, diasRestantes: 4 }));
  it("avisa al 80 % y al pasarse, no antes ni en ambos", () => {
    const con = (g: number) => ids({ plan, transacciones: [mov("I", 1), mov("G", g)] });
    expect([con(799), con(800), con(1000), con(1000.01)]).toEqual([[], ["gasto-80-2026-12"], ["gasto-80-2026-12"], ["gasto-pasado-2026-12"]]);
  });
  it("sin gasto maximo usa el ingreso; sin plan, pide fijarlo", () => {
    expect(ids({ plan: { Ingreso: 100, Gasto: null }, transacciones: [mov("I", 1), mov("G", 101)] })).toEqual(["gasto-pasado-2026-12"]);
    expect(ids({ plan: { Ingreso: null, Gasto: null }, transacciones: [mov("G", 5)] })).toEqual(["plan-2026-12"]);
    expect(ids({ transacciones: [mov("G", 5)] })).toEqual([]); // el plan no cargo
  });
  it("tarjeta por vencer hasta 5 dias antes, tambien al cambiar de ano", () => {
    const t = (DiaPago: number, Tipo = "C") => ({ Id: DiaPago, Tipo, DiaPago, Banco: "B", Alias: "A", Ultimos4: "1" }) as Tarjeta;
    expect(ids({ tarjetas: [t(28), t(2), t(3), t(29, "D")] })).toEqual(["pago-28-2026-12", "pago-2-2027-1"]);
  });
  it("metas cumplidas, por vencer y vencidas", () => {
    const m = (Id: number, Progreso: number, FechaLimite: string | null) => ({ Id, Nombre: "M", MontoObjetivo: 10, MontoActual: 1, Progreso, FechaLimite }) as MetaAhorro;
    expect(ids({ metas: [m(1, 100, "2026-01-01"), m(2, 5, "2027-01-12"), m(3, 5, "2027-01-13"), m(4, 5, "2026-12-27"), m(5, 5, null)] }))
      .toEqual(["meta-vencida-4-2026-12-27", "meta-cerca-2-2027-01-12", "meta-cumplida-1"]);
  });
});

describe("periodos", () => {
  it("compara contra el mismo tramo del mes anterior, sin desbordar febrero", () => {
    const { anterior } = rango("month", new Date(2027, 2, 31));
    expect([anterior[0].getMonth(), anterior[1].getMonth(), anterior[1].getDate()]).toEqual([1, 1, 28]);
  });
  it("no inventa una variacion sin datos previos", () => {
    expect(variacion(100, 0)).toBeNull();
    expect(variacion(150, 100)).toBe(50);
  });
});
