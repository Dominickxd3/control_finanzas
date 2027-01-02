import { describe, expect, it } from "vitest";
import { aliasSinBanco, colorBanco, disenoTarjeta, fondoTarjeta, productoDe, tarjetaDelArchivo } from "./bancos";
import { iconoCategoria } from "./categorias";
import { armarReporte } from "./reporte";
import { leerSSE } from "./events";
import { formatDate, formatMoney, nombreComercio, toDateInputValue } from "./format";
import { calcularAvisos, resumenMes } from "./plan";
import type { MetaAhorro, Tarjeta, Transaccion } from "./types";
import { rango, variacion } from "./periodo";

describe("formato", () => {
  it("no corre las fechas un dia", () => {
    expect(toDateInputValue("2026-12-01T00:00:00.000Z")).toBe("2026-12-01");
    expect(formatDate("2026-12-31")).toContain("31");
  });
  it("formatea soles", () => expect(formatMoney(1234.5)).toBe("S/\u00a01,234.50"));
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
  it("tarjeta: resumen a los 7 dias, aviso a los 3, 1 dia antes y el mismo dia, tambien al cambiar de ano", () => {
    const t = (DiaPago: number, Tipo = "C") => ({ Id: DiaPago, Tipo, DiaPago, Banco: "B", Alias: "A", Ultimos4: "1" }) as Tarjeta;
    expect(ids({ tarjetas: [t(28), t(31), t(29, "D")] })).toEqual(["pago-28-2026-12-0", "pago-31-2026-12-3"]);
    expect(ids({ tarjetas: [t(4), t(3), t(5)] })).toEqual(["pagos-proximos-2027-01-03"]);
    expect(ids({ tarjetas: [t(5)] })).toEqual([]);
    // Un pago genera cuatro claves en toda la semana: cuatro avisos, no uno por dia
    const claves = new Set(Array.from({ length: 12 }, (_, i) => ids({ tarjetas: [t(5)] }, new Date(2026, 11, 25 + i))).flat());
    expect([...claves]).toEqual(["pagos-proximos-2027-01-05", "pago-5-2027-1-3", "pago-5-2027-1-1", "pago-5-2027-1-0"]);
  });
  it("tarjeta: dice cuanto falta y calla si ya se pago", () => {
    const tarjetas = [{ Id: 1, Tipo: "C", DiaCorte: 25, DiaPago: 12, Banco: "BCP", Alias: "A", Ultimos4: "2468" } as Tarjeta];
    const transacciones = [{ ...mov("G", 100.2), TarjetaId: 1, Descripcion: "UBER" }] as Transaccion[];
    const el = (f: Date, pagos = {}) => calcularAvisos({ tarjetas, transacciones, pagos }, f);
    expect(el(new Date(2027, 0, 5))[0].titulo).toContain("100.20");
    expect(el(new Date(2027, 0, 9), { "1:2027-01-12": 0.2 })[0].detalle).toContain("100.00");
    expect(el(new Date(2027, 0, 12), { "1:2027-01-12": 100.2 })).toEqual([]);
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

describe("tarjeta del archivo", () => {
  const t = (Id: number, Tipo: "C" | "D" | "B", Ultimos4: string | null, Banco = "BCP") => ({ Id, Tipo, Ultimos4, Banco });
  const [oro, clasica, ahorro, otro, yape] = [t(1, "C", "1111"), t(2, "C", "2222"), t(3, "D", "3333"), t(4, "D", "4444", "Interbank"), t(5, "B", null, "Yape")];
  const todas = [oro, clasica, ahorro, otro, yape];
  const de = (textos: string[], elegida = oro, lista = todas) => { const r = tarjetaDelArchivo(textos, lista, elegida); return r && [r.tarjeta.Id, r.segura]; };
  it("la reconoce por sus digitos, no por los que nombra un movimiento", () => {
    expect(de(["Estado de Cuenta Tarjeta Visa", "4000-00XX-XXXX-2222 28/09/26 25/10/26"])).toEqual([2, true]);
    expect(de(["03/12/2026 PAGO TARJETA ****2222 80.00", "PAGO ****2222 80.00"])).toBeNull();
    expect(de(["4000-00XX-XXXX-9999"])).toBeNull(); // no esta en el Wallet
    expect(de(["****2222"], oro, [oro, clasica, t(6, "D", "2222")])).toBeNull(); // dos con los mismos digitos
  });
  it("reconoce la que se renovo por su numero anterior, y el actual manda", () => {
    const renovada = { ...clasica, Id: 8, Ultimos4: "8888", NumerosAnteriores: ["9999", "1111"] };
    expect(de(["****9999"], oro, [oro, renovada])).toEqual([8, true]);
    expect(de(["****1111"], renovada, [oro, renovada])).toEqual([1, true]);
  });
  it("una cuenta de ahorros va a la de debito de su banco, si es una sola", () => {
    const textos = ["Estado de Cuenta de Ahorros Cuenta Digital BCP", "05DIC PAGO ****2222 9.00"];
    expect([de(textos), de(textos, ahorro)]).toEqual([[3, false], [3, false]]);
    expect(de(textos, oro, [...todas, t(7, "D", "7777")])).toBeNull();
    expect(de(["Estado de Cuenta de Ahorros"])).toBeNull();
  });
});

describe("nombreComercio", () => {
  it("ordena lo que el banco manda en mayusculas y respeta lo escrito por la persona", () => {
    expect(nombreComercio("MALL AVENTURA SAN JUAN LIMA PE")).toBe("Mall Aventura San Juan");
    expect(nombreComercio("KFC189 - ALAMEDA LIMA PE")).toBe("KFC189 - Alameda");
    expect(nombreComercio("TIENDA DE LA ESQUINA PE")).toBe("Tienda de la Esquina");
    expect(nombreComercio("Cena en LIMA PE")).toBe("Cena en LIMA PE");
  });
});
