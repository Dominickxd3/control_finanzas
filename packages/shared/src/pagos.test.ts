import { describe, expect, it } from "vitest";
import { consumidoSegunEstado, gastoDelMes, porPagar } from "./pagos.js";

const g = (Fecha: string, Monto: number, Descripcion = "WONG", TarjetaId = 1) => ({ Fecha: `${Fecha}T00:00:00.000Z`, Monto, Descripcion, TarjetaId, categoria: { Tipo: "G" } });
const tarjeta = { Id: 1, Tipo: "C", DiaCorte: 25, DiaPago: 12 };
const hoy = new Date(2026, 11, 29);

describe("por pagar", () => {
  it("cobra el periodo cerrado en su fecha y junta lo nuevo para el siguiente", () => {
    const r = porPagar(tarjeta, [g("2026-11-25", 1), g("2026-11-26", 20), g("2026-12-25", 300), g("2026-12-26", 4000), g("2026-12-10", 7, "WONG", 2)], hoy)!;
    expect(r.proximo).toMatchObject({ total: 320, abierto: false, desde: new Date(2026, 10, 26), cierre: new Date(2026, 11, 25), vence: new Date(2027, 0, 12) });
    expect(r.siguiente).toMatchObject({ total: 4000, abierto: true, vence: new Date(2027, 1, 12) });
  });
  it("pasado el vencimiento, el proximo es el periodo abierto", () => {
    expect(porPagar(tarjeta, [], new Date(2027, 0, 12))!.proximo.vence).toEqual(new Date(2027, 0, 12)); // el mismo dia aun se paga
    const r = porPagar(tarjeta, [g("2026-12-28", 50)], new Date(2027, 0, 13))!;
    expect(r).toMatchObject({ proximo: { total: 50, abierto: true, vence: new Date(2027, 1, 12) }, siguiente: null });
  });
  it("descuenta solo los pagos hechos despues del vencimiento anterior", () => {
    const lista = [g("2026-12-10", 191), g("2026-12-12", 150.40, "PAGO DE TARJETA"), g("2026-12-22", 90.8, "PAGO DE TARJETA")];
    const r = porPagar(tarjeta, lista, hoy)!;
    expect(r.proximo).toMatchObject({ total: 191, pagado: 90.8 });
    expect(r.siguiente!.pagado).toBe(0);
  });
  it("preve las cuotas que siguen y no las repite si ya se importaron", () => {
    const bcp = { ...tarjeta, DiaPago: 22 };
    const nov = [g("2026-11-13", 80.50, "MP*PRODUCTOS 05/12"), g("2026-11-20", 200.10, "MERCADO P 05/06"), g("2026-11-20", 9, "PARQUE 24/7")];
    const r = porPagar(bcp, nov, hoy)!;
    expect(r.proximo).toMatchObject({ consumos: 0, total: 280.60, vence: new Date(2027, 0, 22) });
    expect(r.proximo.cuotas.map((c) => c.cuota)).toEqual(["6/12", "6/6"]);
    expect(r.cuotas).toMatchObject([{ n: 6, de: 6, quedan: 0, resta: 0, termina: new Date(2027, 0, 22) }, { n: 6, de: 12, quedan: 6, resta: 483, termina: new Date(2027, 6, 22) }]);
    expect(porPagar(bcp, nov, new Date(2027, 1, 1))!.cuotas).toMatchObject([{ n: 7, de: 12 }]); // la terminada ya no sale
    expect(r.siguiente!.total).toBe(80.50); // la de 6 ya termino
    const dic = porPagar(bcp, [...nov, g("2026-12-13", 80.50, "MP*PRODUCTOS 06/12")], hoy)!;
    expect(dic.proximo).toMatchObject({ consumos: 80.50, total: 280.60 });
  });
  it("con el estado subido usa el cierre y el total del banco", () => {
    const cierres = [{ hasta: "2026-12-27", total: 330 }];
    // La del 25 de noviembre entro en este estado; la del 26 de diciembre la cobrara el siguiente
    const lista = [g("2026-11-25", 10), g("2026-12-10", 316), g("2026-12-27", 14, "SEGURO"), g("2026-12-28", 5), g("2026-12-26", 90, "PAGO DE TARJETA"), g("2026-12-28", 60, "PAGO DE TARJETA")];
    const r = porPagar(tarjeta, lista, hoy, cierres)!;
    expect(r.proximo).toMatchObject({ total: 330, delBanco: true, cierre: new Date(2026, 11, 27), vence: new Date(2027, 0, 12), pagado: 60 }); // lo de antes del cierre ya esta descontado
    expect(r.siguiente).toMatchObject({ total: 5, delBanco: false, desde: new Date(2026, 11, 28) });
    expect(porPagar(tarjeta, [...lista, g("2026-12-26", 40)], hoy, cierres)!).toMatchObject({ proximo: { total: 330 }, siguiente: { total: 45 }, tarde: 40 });
    expect(porPagar(tarjeta, [...lista, g("2026-12-05", 40)], hoy, cierres)!.siguiente!.total).toBe(5); // lo antiguo que no cuadra no se arrastra
  });
  it("lo que ocupa la linea: el pago de ahora, el del mes que sigue y las cuotas de despues", () => {
    // Paga 2000 ahora; de otra compra faltan 5 cuotas de 300, y ya consumio 300 en el periodo nuevo
    const lista = [g("2026-12-10", 1700), g("2026-12-20", 300, "TIENDA A 01/06"), g("2026-12-28", 300)];
    const r = porPagar(tarjeta, lista, hoy)!;
    expect(r.proximo.total).toBe(2000);
    expect(r.luego).toEqual({ siguiente: 600, despues: 1200 });
    expect(porPagar(tarjeta, [...lista, g("2026-12-28", 300, "TIENDA A 02/06")], hoy)!.luego).toEqual({ siguiente: 600, despues: 1200 }); // ya registrada: igual
    expect(porPagar(tarjeta, [], hoy)!.luego).toEqual({ siguiente: 0, despues: 0 });
    // Periodo aun abierto: al mes que sigue solo pasan las cuotas
    expect(porPagar(tarjeta, lista.slice(0, 2), new Date(2026, 11, 20))).toMatchObject({ proximo: { total: 2000, abierto: true }, luego: { siguiente: 300, despues: 1200 } });
  });
  it("al adelantar una compra en cuotas, el contador avanza y el resto queda en las que faltan", () => {
    const lista = [g("2026-12-10", 100), g("2026-12-06", 200, "LAVADORA SUR 01/06")]; // toca 300; despues quedan 5 de 200
    const con = (pagado: number, mas: typeof lista = [], ahora = hoy) => porPagar(tarjeta, [...lista, ...mas], ahora, [], (v) => (v.getMonth() === 0 ? pagado : undefined))!;
    expect(con(300)).toMatchObject({ adelanto: { Monto: 0 }, cuotas: [{ n: 1, quedan: 5, resta: 1000 }] });
    // 795 son casi 4 cuotas: lo que falta es una sola
    expect(con(1095)).toMatchObject({ adelanto: { Monto: 795, a: { nombre: "LAVADORA SUR", de: 6 } }, cuotas: [{ n: 5, quedan: 1, resta: 205 }], siguiente: { total: 205 }, luego: { siguiente: 205, despues: 0 } });
    expect(con(1100).cuotas).toMatchObject([{ n: 5, Monto: 200 }]);
    expect(con(350).cuotas).toMatchObject([{ n: 1, quedan: 5, Monto: 190 }]); // no llega a una cuota
    expect(con(1300)).toMatchObject({ cuotas: [{ n: 6, quedan: 0 }], siguiente: { total: 0 } });
    // En el grafico del mes, la misma cuota
    const mes = (ahora: Date) => gastoDelMes(1, lista, "2027-01", ahora, con(1095, [], ahora).adelantadas);
    expect(mes(new Date(2027, 0, 2))).toMatchObject({ porCargar: 205, cuotas: [{ n: 6, de: 6, quedan: 0 }] });
    expect(mes(new Date(2027, 0, 20))).toMatchObject({ porCargar: 205, cuotas: [{ n: 6, de: 6, quedan: 0 }] });
    // Pasado el vencimiento sigue adelantada, hasta que el banco cobra la siguiente
    const enero = new Date(2027, 0, 20);
    expect(con(1095, [], enero)).toMatchObject({ proximo: { total: 205, cuotas: [{ cuota: "6/6" }] }, adelanto: { Monto: 0 }, cuotas: [{ n: 6, quedan: 0 }] });
    expect(con(1095, [g("2027-01-06", 200, "LAVADORA SUR 02/06")], enero).cuotas).toMatchObject([{ n: 2, quedan: 4 }]);
    expect(con(1095, [], new Date(2027, 1, 20)).cuotas.every((c) => c.n <= c.de)).toBe(true);
    // Si otra compra tambien debe tanto, no se adivina a cual fue
    const otra = [g("2026-12-07", 300, "COCINA NORTE 01/06")];
    expect(con(1395, otra)).toMatchObject({ adelanto: { Monto: 795 }, cuotas: [{ n: 1 }, { n: 1 }] });
    expect(con(1395, otra).adelanto.a).toBeUndefined();
  });
  it("gasto de un mes: compras, cuotas de entonces y, en el mes en curso, las que faltan cargar", () => {
    const nov = [g("2026-11-13", 80.50, "MP*PRODUCTOS 05/12"), g("2026-11-20", 200.10, "MERCADO P 05/06"), g("2026-11-20", 30, "TIENDA 03/03"), g("2026-11-02", 70, "OTRA 01/06", 2), g("2026-11-08", 50), g("2026-11-09", 900, "PAGO DE TARJETA")];
    expect(gastoDelMes(1, nov, "2026-11", hoy)).toMatchObject({ total: 360.60, compras: 50, porCargar: 0, cuotas: [{ n: 5, de: 12, quedan: 7, resta: 563.50 }, { n: 5, de: 6 }, { n: 3, de: 3, quedan: 0 }] });
    expect(gastoDelMes(1, nov, "2026-12", hoy)).toMatchObject({ total: 280.60, compras: 0, porCargar: 280.60, cuotas: [{ n: 6, de: 12 }, { n: 6, de: 6 }] });
    expect(gastoDelMes(1, nov, "2027-01", new Date(2027, 0, 1)).porCargar).toBe(80.50); // la de 6 termino en diciembre
    expect(gastoDelMes(1, [...nov, g("2026-12-13", 80.50, "MP*PRODUCTOS 06/12")], "2026-12", hoy)).toMatchObject({ total: 280.60, porCargar: 200.10 }); // sin contar dos veces
    expect(gastoDelMes(1, nov, "2026-09", hoy)).toEqual({ total: 0, compras: 0, cuotas: [], porCargar: 0 });
  });
  it("consumido segun el estado de cuenta: lo utilizado al cierre, menos lo pagado y mas lo nuevo", () => {
    const t = { Id: 1, Tipo: "C", DiaCorte: 25, DiaPago: 20 };
    const e = { hasta: "2026-12-25", utilizada: 3000, total: 2000, pagos: [450] };
    const movs = [g("2026-12-25", 70), g("2026-12-27", 100), g("2026-12-27", 50, "TIENDA 01/06"), g("2026-12-28", 80, "OTRA 05/12"), g("2026-12-28", 40, "AJENA", 2)];
    const ver = (pagado?: number, dia = hoy) => consumidoSegunEstado(t, movs, e, () => pagado, dia);
    expect(ver()).toBe(3400);
    expect(ver(2000)).toBe(1400);
    expect(ver(450)).toBe(3400); // ese pago ya estaba en el estado
    expect(ver(undefined, new Date(2027, 0, 22))).toBe(1400); // ya vencio
    expect(ver(undefined, new Date(2027, 0, 26))).toBeNull(); // falta el estado de enero
  });
  it("no calcula sin fechas ni en debito, y respeta los meses cortos", () => {
    expect(porPagar({ ...tarjeta, DiaPago: null }, [], hoy)).toBeNull();
    expect(porPagar({ ...tarjeta, Tipo: "D" }, [], hoy)).toBeNull();
    const r = porPagar({ ...tarjeta, DiaCorte: 31, DiaPago: 20 }, [g("2027-02-28", 5), g("2027-03-01", 60)], new Date(2027, 2, 5))!;
    expect(r).toMatchObject({ proximo: { total: 5, cierre: new Date(2027, 1, 28), vence: new Date(2027, 2, 20) }, siguiente: { total: 60 } });
  });
});

describe("compras que el banco cobra en el estado siguiente", () => {
  const visa = { Id: 1, Tipo: "C", DiaCorte: 25, DiaPago: 20 };
  const c = (Fecha: string, Monto: number, Descripcion = "TIENDA", Hora: string | null = null) => ({ Fecha, Monto, Descripcion, Hora, TarjetaId: 1, categoria: { Tipo: "G" } });
  const hoy = new Date(2026, 11, 31);
  const recientes = [c("2026-11-10", 200), c("2026-11-24", 50), c("2026-11-25", 4), c("2026-11-25", 7, "SEGURO DE DESGRAVAMEN"), c("2026-12-10", 300), c("2026-12-23", 90), c("2026-12-23", 30, "OTRA", "19:00"), c("2026-12-26", 11)];
  // El de diciembre cobro los 4 de noviembre y dejo para enero los 30 y los 11
  const cierres = [{ hasta: "2026-12-27", total: 394 }, { hasta: "2026-11-25", total: 257 }];
  it("cuadra al centimo contando lo que quedo del mes anterior", () => {
    expect(porPagar(visa, recientes, hoy, cierres)?.tarde).toBe(41);
  });
  it("sin el total, la linea usada al cerrar dice lo que aun no cobraba", () => {
    // Debia 60 de noviembre y 107.30 de diciembre, pago 60 y 79.80: quedaban 27.50. Los 25.40 del 24 pasan a febrero
    const lista = [c("2026-11-10", 60), c("2026-12-10", 96.1), c("2026-12-24", 11.2), c("2026-12-24", 25.4, "GASEOSA", "21:30"), c("2026-12-27", 18.7)];
    const estado = (utilizada: number) => [{ hasta: "2026-12-25", total: null, utilizada, descontados: [60, 79.8] }];
    expect(porPagar(visa, lista, hoy, estado(27.5))).toMatchObject({ proximo: { total: 107.3, delBanco: false }, siguiente: { total: 44.1 }, tarde: 25.4 });
    // El detalle del pago que sigue suma lo mismo que su total
    const r = porPagar(visa, lista, hoy, estado(27.5))!;
    const suma = (l: { Monto: number }[]) => l.reduce((s, m) => s + m.Monto, 0);
    expect(suma(r.detalle.tarde)).toBeCloseTo(25.4);
    expect(suma(r.detalle.tarde) + suma(r.detalle.nuevas) + suma(r.siguiente!.cuotas)).toBeCloseTo(44.1);
    expect(porPagar(visa, lista, hoy, estado(52.9))).toMatchObject({ proximo: { total: 132.7 }, siguiente: { total: 18.7 }, tarde: 0 }); // ya la cobro
    expect(porPagar(visa, lista, hoy, estado(40))).toMatchObject({ proximo: { total: 132.7 }, tarde: 0 }); // no cuadra: no se adivina
  });
  describe("sin el total no cambia nada si no hay certeza", () => {
    const dic = [{ hasta: "2026-12-25", total: null, utilizada: 27.5, descontados: [79.8] }];
    const lista = [c("2026-12-10", 107.3), c("2026-12-24", 25.4), c("2026-12-27", 18.7)];
    const montos = (l: typeof lista, cierres?: Parameters<typeof porPagar>[3], t = visa) => { const r = porPagar(t, l, hoy, cierres)!; return [r.proximo.total, r.siguiente!.total, r.tarde]; };
    const porFecha = [132.7, 18.7, 0];
    it("sin estado de cuenta, o sin su linea, va por fecha", () => {
      expect(montos(lista)).toEqual(porFecha);
      expect(montos(lista, [{ hasta: "2026-12-25", total: null }])).toEqual(porFecha);
    });
    it("con pagos parciales o sin pagar", () => {
      expect(montos(lista, [{ ...dic[0], utilizada: 57.3, descontados: [50] }])).toEqual([107.3, 44.1, 25.4]);
      expect(montos(lista, [{ ...dic[0], utilizada: 107.3, descontados: [] }])).toEqual([107.3, 44.1, 25.4]);
      expect(montos(lista, [{ ...dic[0], utilizada: 47.3, descontados: [30, 30] }])).toEqual([107.3, 44.1, 25.4]);
    });
    it("con deuda de antes o cuotas, la linea no cuadra y va por fecha", () => {
      expect(montos(lista, [{ ...dic[0], utilizada: 527.5 }])).toEqual(porFecha);
      const conCuotas = [...lista, c("2026-12-05", 100, "TV 01/12")];
      expect(montos(conCuotas, [{ ...dic[0], utilizada: 1227.5 }])).toEqual(montos(conCuotas));
    });
    it("solo mira lo comprado en los ultimos dias, y cada tarjeta lo suyo", () => {
      const antigua = [c("2026-12-10", 107.3), c("2026-12-12", 25.4), c("2026-12-27", 18.7)];
      expect(montos(antigua, dic)).toEqual(porFecha);
      expect(montos([...lista, { ...c("2026-12-24", 5), TarjetaId: 2 }], dic)).toEqual([107.3, 44.1, 25.4]);
    });
    it("lo que paso de un mes a otro no se pierde ni se cuenta dos veces", () => {
      const nov = { hasta: "2026-11-25", total: null, utilizada: 60, descontados: [] as number[] };
      const dos = [c("2026-11-10", 60), c("2026-11-24", 9), ...lista];
      expect(montos(dos, [nov, { hasta: "2026-12-25", total: null, utilizada: 116.3, descontados: [60] }])).toEqual([116.3, 44.1, 25.4]);
    });
  });
  it("un descuadre antiguo no se arrastra hasta hoy", () => {
    const viejos = [c("2026-09-10", 900), c("2026-09-22", 150, "CUOTA 04/06"), c("2026-09-26", 60), c("2026-10-10", 100), c("2026-10-23", 65)];
    const antes = [{ hasta: "2026-09-27", total: 100 }, { hasta: "2026-10-25", total: 95 }];
    expect(porPagar(visa, [...viejos, ...recientes], hoy, [...cierres, ...antes])?.tarde).toBe(41);
  });
});
