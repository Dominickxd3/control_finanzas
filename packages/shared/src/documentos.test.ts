import { describe, expect, it } from "vitest";
import { bancoDeTexto, billeteraDelConsumo, coincidencias, conOtroMedio, cuotaDeCompra, detectarBanco, importadosDe, leerEstado, lineasDeTabla, otroBanco, porCorregir, porQueVacio, sugerirCategoria, yaRegistrados, type Linea } from "./documentos.js";
import { leerBoleta } from "./planillas.js";
import { esPagoTarjeta } from "./neto.js";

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
  it("toma la linea utilizada al cierre, en el orden que la ponga cada banco", () => {
    const linea = (...s: string[]) => leerEstado(["Fecha de corte: 25/11/2026", ...s, "10/11/2026 TAMBO 5.00", "12/11/2026 PAGO DE TARJETA GRACIAS 90.00-"].map(l), hoy).periodos[0].linea;
    expect(linea("Línea de crédito S/|-|Línea utilizada S/|=|Crédito disponible S/", "4,000|1,250.50|2,749.50")).toMatchObject({ hasta: "2026-11-25", utilizada: 1250.5, pagos: [90] });
    expect(linea("Tu|línea de crédito|Tu|saldo disponible|Tu|línea de crédito utilizada", "actual es:|al 25/11/2026 es:|al 25/11/2026 es:", "S/1,000.00|S/900.00|S/100.00")).toMatchObject({ utilizada: 100 });
    expect(linea("Línea de crédito|Línea utilizada|Crédito disponible", "4,000|1,250.50|99.00")).toBeNull(); // no cuadra
  });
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
      ["2026-12-03", "TIENDA 02/06", 200, "PEN", "compra", "2/6"],
      ["2026-12-15", "PAGO DE TARJETA GRACIAS", 500, "PEN", "abono", null],
      ["2026-12-16", "SEGURO DESGRAVAMEN", 9.9, "PEN", "cargo", null],
    ]);
  });
  it("cada cuota va al mes en que se cobra y la siguiente no parece repetida", () => {
    const leer = (corte: string, ...s: string[]) => leerEstado([`Fecha de corte: ${corte}`, ...s].map(l), hoy).consumos;
    const segunda = leer("25/11/2026", "05/10/2026 SAGA FALABELLA CUOTA 02/06 200.00");
    const tercera = leer("25/12/2026", "05/10/2026 SAGA FALABELLA CUOTA 03/06 200.00", "19/12/2026 RIPLEY 1 DE 3 90.00", "02/12/2026 WONG 20.00");
    expect(segunda.map((c) => [c.Fecha, c.Monto, c.cuota])).toEqual([["2026-11-05", 200, "2/6"]]);
    expect(tercera.map((c) => [c.Fecha, c.cuota])).toEqual([["2026-12-05", "3/6"], ["2026-12-19", "1/3"], ["2026-12-02", null]]);
    const guardada = [{ Monto: 200, Fecha: "2026-11-05T00:00:00.000Z", categoria: { Tipo: "G" } }];
    expect(yaRegistrados(tercera, guardada).size).toBe(0);
    expect([...yaRegistrados(segunda, guardada)]).toEqual([0]); // el mismo archivo otra vez si se omite
    expect(leer("28/02/2026", "31/12/2025 SAGA 3/6 50.00", "26/02/2026 WONG 1.00")[0].Fecha).toBe("2026-02-28");
    expect(leer("12/12/2026", "20/10/2026 SAGA 2/6 50.00")[0].Fecha).toBe("2026-11-20"); // tras el corte: mes anterior
  });
  it("BCP: suma las cuotas una vez, incluye el seguro sin fecha y reconoce el pago del saldo anterior", () => {
    const { consumos, total } = leerEstado([
      "Ciclo de Facturación", "Número de tarjeta Del Al (día de cierre)", "4000-00XX-XXXX-1234 26/10/26 25/11/26", "Fecha límite de pago", "22/12/26",
      "Fecha@50|Soles@740|Dólares@830", "SALDO ANTERIOR@300|500.00@730", "10Nov@50|10Nov@100|PAGO BANCA MOVIL@300|PAGO@600|500.00-@735", "26Oct@50|23Oct@100|TIENDA UNO LIMA PE@300|CONSUMO@600|65.00@730",
      "25Nov@50|25Nov@100|CUOTA DEL MES@300|CARGO@600|280.60@730", "FECHA DE COBRO DE MEMBRESIA: 25/05/2027 - MONTO S/ 170.00 - PERIODO Del 01/05/2026 al 30/04/2027",
      "INTERESES@300", "GASTO MENSUAL POR SEGURO DE DESGRAVAMEN@400|7.85@730", "MONTO TOTAL FACTURADO@300|353.45@730",
      "25Nov@50|13Jul@100|COMERCIO A 966.00 05/12 0.00 % 80.50 0.00@600|80.50@730", "25Nov@50|20Jul@100|COMERCIO B 1,200.60 05/06 0.00 % 200.10 0.00@600|200.10@730",
    ].map(l), hoy);
    expect(consumos.map((c) => [c.Fecha, c.Descripcion, c.Monto, c.tipo, c.cuota])).toEqual([
      ["2026-11-10", "PAGO BANCA MOVIL PAGO", 500, "abono", null], ["2026-10-23", "TIENDA UNO LIMA", 65, "compra", null],
      ["2026-11-13", "COMERCIO A 05/12", 80.50, "compra", "5/12"], ["2026-11-20", "COMERCIO B 05/06", 200.10, "compra", "5/6"],
      ["2026-11-25", "GASTO MENSUAL POR SEGURO DE DESGRAVAMEN", 7.85, "cargo", null],
    ]);
    expect(total).toEqual({ banco: 353.45, leido: 353.45, coincide: true });
  });
  it("cuenta de ahorros BCP: varios meses en un PDF, cada uno con su anio y su total", () => {
    const mes = (rango: string, ...filas: string[]) => ["Estado de Cuenta de Ahorros", "PEREZ@67|ROJAS ANA MARIA@240", "FECHA DE ESTADO DE CUENTA", `900,100@96|DEL@383|${rango}@556`, "DESCRIPCION@221|CARGOS / DEBE@387|ABONOS / HABER@533", ...filas];
    const { consumos, periodos, total, anioSupuesto, ultimos4 } = leerEstado([
      ...mes("01/02/25 AL 28/02/25", "SALDO ANTERIOR@224|50.00@562", "31ENE@73|31ENE@116|Pago YAPE a 191001@253|1.00@426", "03FEB@73|03FEB@116|Pago YAPE de 19102@253|20.00@562", "04FEB@73|04FEB@116|PLIN-ANA MARIA PER@253|30.00@426",
        "05FEB@73|05FEB@116|PLIN-ANA MARIA SOTO@253|8.00@426", "06FEB@73|06FEB@116|WARDA@253|*@289|5.00@426", "07FEB@73|07FEB@116|PAG.T.PROP.VISA.BM@253|15.00@426", "28FEB@73|28FEB@116|MANT. CUENTA FEB25@253|1@289|0.00@426", "TOTAL MOVIMIENTO@219|59.00@429|20.00@562", "11.00@560", "SALDO@155"),
      ...mes("01/12/25 AL 31/12/25", "02DIC@73|02DIC@116|YQ-BODEGA SOL@253|9.00@426", "03DIC@73|03DIC@116|TRAN.CTAS.PROP.BM@253|*@289|7.00@562", "TOTAL MOVIMIENTO@219|9.50@429|7.00@562"),
    ].map(l), hoy, true);
    expect(consumos.map((c) => [c.Fecha, c.Descripcion, c.Monto, c.tipo, c.interno, c.periodo])).toEqual([
      ["2025-12-02", "YQ-BODEGA SOL", 9, "compra", undefined, "2025-12-31"], ["2025-12-03", "TRAN.CTAS.PROP.BM", 7, "abono", "propio", "2025-12-31"],
      ["2025-01-31", "PAGO YAPE A 191001", 1, "compra", undefined, "2025-02-28"], ["2025-02-03", "PAGO YAPE DE 19102", 20, "abono", undefined, "2025-02-28"],
      ["2025-02-04", "PLIN-ANA MARIA PER", 30, "abono", "propio", "2025-02-28"], ["2025-02-05", "PLIN-ANA MARIA SOTO", 8, "compra", undefined, "2025-02-28"],
      ["2025-02-06", "WARDA", 5, "abono", "propio", "2025-02-28"], ["2025-02-07", "PAG.T.PROP.VISA.BM", 15, "abono", "tarjeta", "2025-02-28"],
    ]);
    expect(periodos).toMatchObject([{ hasta: "2025-12-31", total: { banco: 9.5, leido: 9, coincide: false } }, { hasta: "2025-02-28", total: { banco: 59, leido: 59, coincide: true } }]);
    expect([total?.coincide, anioSupuesto, ultimos4]).toEqual([false, false, null]);
    expect(billeteraDelConsumo("YQ-BODEGA SOL", [{ Id: 2, Banco: "Yape", Tipo: "B", VinculadaId: 1 }], 1)?.uso).toBe("gasto");
  });
  it("cuenta: el saldo del banco dice que entra y que sale, y encuentra donde deja de cuadrar", () => {
    const hoja = (...f: string[]) => ["SCOTIABANK PERU", "Fecha@50|Detalle@200|Importe S/@400|Saldo@500", "SALDO INICIAL@200|100.00@500", ...f].map(l);
    const bien = leerEstado(hoja("02/12/2026@50|ANA PRUEBA@200|30.00@400|130.00@500", "03/12/2026@50|BODEGA@200|130.00@400|0.00@500", "04/12/2026@50|LUIS DEMO@200|12.50@400|12.50@500"), hoy, true);
    expect(bien.consumos.map((c) => c.tipo)).toEqual(["abono", "compra", "abono"]); // ni signo ni texto lo decian
    expect(bien.saldo).toEqual({ coincide: true, final: { monto: 12.5, hasta: "2026-12-04" } });
    const falta = leerEstado(hoja("02/12/2026@50|ANA PRUEBA@200|30.00@400|130.00@500", "03/12/2026@50|BODEGA@200|10.00@400|120.00@500", "05/12/2026@50|TIENDA@200|5.00@400|90.00@500"), hoy, true);
    expect(falta.saldo).toEqual({ coincide: false, falla: { Fecha: "2026-12-05", Descripcion: "TIENDA" } });
    // De lo mas nuevo a lo mas antiguo tambien
    expect(leerEstado(["Fecha@50|Detalle@200|Importe S/@400|Saldo@500", "04/12/2026@50|LUIS DEMO@200|12.50@400|12.50@500", "03/12/2026@50|BODEGA@200|130.00@400|0.00@500", "02/12/2026@50|ANA PRUEBA@200|30.00@400|130.00@500"].map(l), hoy, true).saldo).toEqual({ coincide: true, final: { monto: 12.5, hasta: "2026-12-04" } });
    // Sin columna de saldos: inicial, final y lo de en medio
    const suelto = (final: string) => leerEstado(["Fecha@50|Cargos@400|Abonos@500", "SALDO ANTERIOR@200|50.00@500", "02/12/2026@50|BODEGA@200|20.00@400", "03/12/2026@50|SUELDO@200|70.00@500", `SALDO FINAL ${final}`].map(l), hoy, true).saldo;
    expect([suelto("100.00"), suelto("90.00")]).toEqual([{ coincide: true, final: { monto: 100, hasta: "2026-12-03" } }, { coincide: false }]);
    expect(leerEstado(["02/12/2026 BODEGA 20.00"].map(l), hoy, true).saldo).toBeNull();
  });
  it("en Excel tambien usa la columna de saldos", () => {
    const leer = (...f: (string | number)[][]) => leerEstado(lineasDeTabla([["Fecha", "Descripción", "Monto", "Saldo"], ...f]), hoy, true);
    const bien = leer(["01/12/2026", "SALDO INICIAL", "", 100], ["02/12/2026", "ANA PRUEBA", 30, 130], ["03/12/2026", "BODEGA", 50, "80.00"]);
    expect([bien.consumos.map((c) => [c.Descripcion, c.Monto, c.tipo]), bien.saldo]).toEqual([[["ANA PRUEBA", 30, "abono"], ["BODEGA", 50, "compra"]], { coincide: true, final: { monto: 80, hasta: "2026-12-03" } }]);
    expect(leer(["02/12/2026", "ANA PRUEBA", 30, 130], ["03/12/2026", "BODEGA", 50, 80], ["04/12/2026", "TIENDA", 5, 60]).saldo?.falla?.Descripcion).toBe("TIENDA");
  });
  it("reconoce el banco por sus titulos y explica un archivo sin movimientos", () => {
    expect(detectarBanco(["Estado de cuenta BBVA", "02/12/2026 PAGO TARJETA INTERBANK 20.00"].map(l))).toBe("BBVA");
    expect(detectarBanco(["02/12/2026 PAGO TARJETA INTERBANK 20.00"].map(l))).toBeNull();
    expect(detectarBanco(["01/12/2026 PAGASTE BODEGA 2.00", "02/12/2026 TE PAGÓ ANA 2.00"].map(l))).toBe("Yape");
    expect(bancoDeTexto("Banco de Crédito BCP")).toBe("BCP");
    expect([otroBanco("BCP", "iO"), otroBanco("BBVA", "BCP"), otroBanco(null, "BCP")]).toEqual([false, true, false]);
    expect(porQueVacio([])).toBe("SIN_TEXTO");
    expect(porQueVacio(["Estado de cuenta de la tarjeta de crédito de ejemplo"].map(l))).toBe("SIN_IMPORTES");
    expect(porQueVacio(["Estado de cuenta de la tarjeta de crédito de ejemplo", "Total 20.00"].map(l))).toBe("SIN_FECHAS");
  });
  it("tarjeta BCP: varios ciclos, montos sin cero, cargos en dolares y saldo a favor", () => {
    const ciclo = (rango: string, ...filas: string[]) => ["Número de tarjeta Del Al (día de cierre)", `4000-00XX-XXXX-1234@451|${rango}@543`, "Soles@475|Dólares@531", ...filas];
    const { consumos, periodos } = leerEstado([
      ...ciclo("28/09/26 25/10/26", "SALDO ANTERIOR@204|64.96@485", "01Oct@81|01Oct@122|PAGO BANCA MOVIL@213|PAGO@408|64.96-@490", "02Oct@81|01Oct@122|BODEGA LIMA PE@317|CONSUMO@422|3.00@485", "16Oct@81|16Oct@122|REG. SEGURO DE DESGRAVAMEN@286|DEVOLUCION@435|.15-@490", "MONTO TOTAL FACTURADO@300|2.85@485"),
      ...ciclo("26/08/26 27/09/26", "SALDO ANTERIOR@204|100.00@485", "31Ago@81|31Ago@122|PAGO BANCA MOVIL@213|PAGO@408|150.00-@490", "01Set@81|01Set@122|SALDO A FAVOR DIRIGIDO A DEUDA CUOTAS@300|CARGO@413|50.00@485", "02Set@81|01Set@122|TIENDA UNO LIMA PE@317|CONSUMO@422|64.00@485",
        "INTERESES@181|.12@531", "GASTO MENSUAL POR SEGURO DE DESGRAVAMEN@300|.96@485", "MONTO TOTAL FACTURADO@300|64.96@485|.12@531", "01Set@81|01Set@122|PREPAGO CREDITO E@200|50.00@420"),
    ].map(l), hoy);
    expect(consumos.map((c) => [c.Fecha, c.Monto, c.Moneda, c.tipo])).toEqual([
      ["2026-10-01", 64.96, "PEN", "abono"], ["2026-10-01", 3, "PEN", "compra"], ["2026-10-16", 0.15, "PEN", "abono"],
      ["2026-08-31", 150, "PEN", "abono"], ["2026-09-01", 64, "PEN", "compra"], ["2026-09-27", 0.12, "USD", "cargo"], ["2026-09-27", 0.96, "PEN", "cargo"],
    ]);
    expect(periodos.map((p) => p.total?.coincide)).toEqual([true, true]);
  });
  it("un movimiento importado de otro mes no hace parecer repetido ni corrige al nuevo", () => {
    const nuevos = leerEstado(["Fecha de corte: 30/11/2026", "01/11/2026 PAGO YAPE A 191002 1.00", "02/11/2026 TAMBO 5.00", "30/11/2026 PAGO YAPE A 191003 1.00"].map(l), hoy, true).consumos;
    const g = (Descripcion: string, Fecha: string, Monto: number) => ({ Descripcion, Fecha, Monto, TarjetaId: 1, categoria: { Tipo: "G", Nombre: "Ocio" } });
    const antes = [g("PAGO YAPE A 191001", "2026-10-31", 1), g("TAMBO", "2026-10-31", 5), g("TAMBO", "2026-10-30", 7)];
    expect([coincidencias(nuevos, antes).size, porCorregir(nuevos, antes, 1).size]).toEqual([0, 0]);
    expect(coincidencias(nuevos, [g("almuerzo", "2026-10-31", 1)]).size).toBe(1); // lo anotado a mano si puede diferir en dias
    const cats = [{ Nombre: "Ocio", Tipo: "G" }, { Nombre: "Otros gastos", Tipo: "G" }];
    expect(["PAGO YAPE A 191001", "PAGO YAPE A 191009"].map((d) => sugerirCategoria(d, cats, antes)?.Nombre)).toEqual(["Ocio", "Otros gastos"]);
  });
  it("lo pagado con otro medio no hace parecer repetida una compra con la tarjeta", () => {
    const { consumos } = leerEstado(["12/12/2026 BODEGA DEMO 4.00", "13/12/2026 FERRETERIA UNO 9.00"].map(l), hoy);
    const tarjetas = [{ Id: 1, Tipo: "C" }, { Id: 2, Tipo: "C" }, { Id: 4, Tipo: "D" }, { Id: 5, Tipo: "B", VinculadaId: 4 }];
    const g = (Descripcion: string | null, TarjetaId: number | null, Monto = 4) => ({ Descripcion, TarjetaId, Monto, Fecha: "2026-12-12", categoria: { Tipo: "G" } });
    const halla = (m: ReturnType<typeof g>, en = 1) => coincidencias(consumos, [m], (i, x) => conOtroMedio(consumos[i].Descripcion, en, x, tarjetas)).size;
    expect([halla(g("ANA PRU", 5)), halla(g("BODEGA DEMO", 5)), halla(g("BOTICA DOS", 2, 9))]).toEqual([0, 0, 0]);
    expect([halla(g("almuerzo", null)), halla(g("almuerzo", 1)), halla(g("FERRETERIA UNO", 2, 9)), halla(g("ANA PRU", 5), 4)]).toEqual([1, 1, 1, 1]);
  });
  it("no corrige una compra del estado anterior con otra del mismo comercio", () => {
    const { consumos } = leerEstado(["25/11/2026 TAMBO SUR 5.00", "28/11/2026 WONG 9.00"].map(l), hoy);
    const g = (Fecha: string) => [{ Descripcion: "TAMBO NORTE", Fecha, Monto: 19, TarjetaId: 1, categoria: { Tipo: "G" } }];
    expect([porCorregir(consumos, g("2026-11-23"), 1).size, porCorregir(consumos, g("2026-11-26"), 1).size]).toEqual([0, 1]);
  });
  it("reconoce lo que entro con el mismo archivo, no lo anotado a mano", () => {
    const { consumos } = leerEstado(["Fecha@50|Detalle@200|Soles@400|Dólares@500", "12DIC@50|SPOTIFY@200|7.50@500", "12DIC@50|TAMBO@200|8.00@400", "12DIC@50|TAMBO@200|8.00@400", "13DIC@50|METRO@200|9.00@400"].map(l), hoy);
    const g = (Id: number, Descripcion: string, Monto: number, Fecha = "2026-12-12", Tipo = "G") => ({ Id, Descripcion, Monto, Fecha: `${Fecha}T00:00:00.000Z`, categoria: { Tipo } });
    expect(importadosDe(consumos, [
      g(1, "SPOTIFY", 28.4), g(2, "TAMBO", 8), g(3, "TAMBO", 8), g(4, "TAMBO", 8), g(5, "metro del centro", 9, "2026-12-13"), g(6, "METRO", 9, "2026-12-14"), g(7, "METRO", 10, "2026-12-13"), g(8, "METRO", 9, "2026-12-13", "I"),
    ]).map((m) => m.Id)).toEqual([1, 2, 3]);
  });
  it("se adapta a otros formatos de fecha, importe y orden", () => {
    const leer = (...s: string[]) => leerEstado(s.map(l), hoy).consumos.map((c) => [c.Fecha, c.Descripcion, c.Monto, c.tipo]);
    expect(leer("2026-12-15 14:30 WONG 20.00", "15.12.2026 TAMBO 8.00", "15 de diciembre de 2026 METRO S/ 9.50", "15 Dec 2026 UBER 7.00", "03 AUG 2026 KFC 5.00")).toEqual([
      ["2026-12-15", "WONG", 20, "compra"], ["2026-12-15", "TAMBO", 8, "compra"], ["2026-12-15", "METRO", 9.5, "compra"], ["2026-12-15", "UBER", 7, "compra"], ["2026-08-03", "KFC", 5, "compra"],
    ]);
    expect(leer("15/12/2026 TIENDA A 1,020.00 CR", "15/12/2026 TIENDA B (30.00)", "15/12/2026 TIENDA C - S/ 40.00", "15/12/2026 CRUZ DEL SUR 50.00")).toEqual([
      ["2026-12-15", "TIENDA A", 1020, "abono"], ["2026-12-15", "TIENDA B", 30, "abono"], ["2026-12-15", "TIENDA C", 40, "abono"], ["2026-12-15", "CRUZ DEL SUR", 50, "compra"],
    ]);
    expect(leer("15/12/2026 SAGA 1.234,56", "16/12/2026 WONG 20,00")).toEqual([["2026-12-15", "SAGA", 1234.56, "compra"], ["2026-12-16", "WONG", 20, "compra"]]);
    expect(leer("WONG LIMA 15/12/2026 20.00", "Pago mínimo hasta 22/12/2026 5.00")).toEqual([["2026-12-15", "WONG LIMA", 20, "compra"]]);
  });
  it("comprueba la suma contra el total del banco", () => {
    const total = (...s: string[]) => leerEstado(["15/12/2026 WONG 20.00", "16/12/2026 TAMBO 8.00", ...s].map(l), hoy).total;
    expect(total()).toBeNull();
    expect(total("Total a pagar S/ 28.00")).toEqual({ banco: 28, leido: 28, coincide: true });
    expect(total("Pago mínimo S/ Pago total S/", "5.00 28.00")?.coincide).toBe(true);
    expect(total("Saldo anterior 100.00", "10/12/2026 PAGO RECIBIDO 60.00-", "Deuda total S/ 68.00")?.coincide).toBe(true);
    expect(total("Total facturado S/ 95.00")).toEqual({ banco: 95, leido: 28, coincide: false });
  });
  it("propone corregir el monto, la fecha o la tarjeta mal registrados, sin confundir otros gastos", () => {
    const { consumos } = leerEstado(["10/12/2026 IZI ESKISITOS LIMA 70.00", "12/12/2026 WONG LIMA 30.00", "15/12/2026 SPOTIFY 11.90", "18/12/2026 UBER TRIP 9.00"].map(l), hoy);
    const g = (Descripcion: string, Fecha: string, Monto: number, TarjetaId: number | null = 1) => ({ Descripcion, Fecha, Monto, TarjetaId, categoria: { Tipo: "G" } });
    const mov = [g("Eskisitos cena", "2026-12-11", 7), g("wong", "2026-12-20", 30), g("Spotify", "2026-12-15", 11.9, null), g("Uber", "2026-12-18", 5, 2)];
    expect([...porCorregir(consumos, mov, 1)]).toEqual([[2, mov[2]], [0, mov[0]], [1, mov[1]]]); // Uber es de otra tarjeta y otro monto
    expect(porCorregir(consumos, [g("Spotify", "2026-11-15", 11.9), g("Farmacia Lima", "2026-12-12", 25), g("IZI ESKISITOS", "2026-12-10", 70)], 1).size).toBe(0);
  });
  it("en estados antiguos toma el anio del corte, no el de hoy", () => {
    const leer = (...s: string[]) => {
      const { consumos, anioSupuesto } = leerEstado(s.map(l), hoy);
      return [consumos.map((c) => c.Fecha), anioSupuesto];
    };
    expect(leer("Fecha de corte: 12/02/2025", "03 FEB WONG 20.00", "28 DIC TAMBO 8.00")).toEqual([["2025-02-03", "2024-12-28"], false]);
    expect(leer("Periodo del 13 de enero al 12 de febrero del 2025", "03/02 WONG 20.00")).toEqual([["2025-02-03"], false]);
    expect(leer("Fecha de cierre|Último día de pago", "12-FEB-25 08-MAR-25", "03 FEB WONG 20.00")).toEqual([["2025-02-03"], false]);
    expect(leer("Próximo corte 12/03/2026", "Último día de pago 08/03/2025", "03 FEB WONG 20.00")).toEqual([["2025-02-03"], false]);
    expect(leer("03 FEB WONG 20.00")).toEqual([["2026-02-03"], true]);
    expect(leer("03/02/2025 WONG 20.00")).toEqual([["2025-02-03"], false]);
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
      Tipo: "M", Mes: "2026-11", Ingresos: 1700, Neto: 1370.36,
      Descuentos: [
        { Nombre: "AFP aporte", Monto: 170 }, { Nombre: "AFP comisión", Monto: 26.35 }, { Nombre: "AFP seguro", Monto: 23.29 },
        { Nombre: "Préstamo", Monto: 100 }, { Nombre: "Sin identificar", Monto: 10 },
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
      Tipo: "M", Mes: "2026-12", Ingresos: 2100, Neto: 1772.6,
      Descuentos: [{ Nombre: "Canasta navideña", Monto: 100 }, { Nombre: "AFP aporte", Monto: 200 }, { Nombre: "AFP seguro", Monto: 27.4 }],
      Pagos: [{ Nombre: "Sueldo basico dias", Monto: 2000 }, { Nombre: "Canasta navideña", Monto: 100 }],
      Aportes: [{ Nombre: "Essalud", Monto: 180 }, { Nombre: "Seguro vida ley", Monto: 4 }],
    });
  });
  it("lee los totales en cuadro y no inventa si no encuentra nada", () => {
    expect(leerBoleta(["Periodo: 12/2026", "ONP 221.00", "Total ingresos Total descuentos Neto a pagar", "1,700.00 221.00 1,479.00"].map(l), hoy))
      .toEqual({ Tipo: "M", Mes: "2026-12", Ingresos: 1700, Neto: 1479, Descuentos: [{ Nombre: "ONP", Monto: 221 }] });
    expect(leerBoleta([l("Hola")], hoy)).toEqual({ Tipo: "M", Mes: null, Ingresos: null, Neto: null, Descuentos: [] });
  });
  it("reconoce sola la gratificacion", () => {
    expect(leerBoleta([
      "SUELDO BÁSICO 2,000.00", "PLANILLA GRATIFICACION MES: 12 - 2026", "01 Ingresos", "GRATIFICACION 2,000.00", "BONIF. EXTRAORDINARIA LEY 29351 180.00",
      "IMPORTE TOTAL 2,180.00 0.00", "TOTAL A PAGAR: S/. 2,180.00",
    ].map(l), hoy)).toEqual({ Tipo: "G", Mes: "2026-12", Ingresos: 2180, Neto: 2180, Descuentos: [], Pagos: [{ Nombre: "Gratificacion", Monto: 2000 }, { Nombre: "Bonif. extraordinaria ley", Monto: 180 }] });
    // Sin decirlo en el titulo y con dos copias en la hoja
    const hoja = ["BOLETA DE PAGO", "PERIODO: JULIO 2026", "GRATIFICACION FIESTAS PATRIAS 1,000.00 RENTA QUINTA 50.00", "TOTAL INGRESOS 1,000.00 TOTAL DESCUENTOS 50.00 NETO A PAGAR 950.00"];
    expect(leerBoleta([...hoja, ...hoja].map(l), hoy)).toMatchObject({ Tipo: "G", Mes: "2026-07", Ingresos: 1000, Neto: 950 });
  });
  it("reconoce sola la CTS: lo depositado, no la base del calculo", () => {
    expect(leerBoleta([
      "LIQUIDACION DE COMPENSACION POR TIEMPO DE SERVICIOS", "PERIODO: DEL 01/05/2026 AL 31/10/2026", "SUELDO BASICO 1,800.00", "1/6 GRATIFICACION 300.00",
      "TOTAL REMUNERACION COMPUTABLE 2,100.00", "MONTO A DEPOSITAR 1,050.00", "CUENTA CTS: BANCO DEMO",
    ].map(l), hoy)).toEqual({ Tipo: "C", Mes: "2026-11", Ingresos: 1050, Neto: 1050, Descuentos: [] });
    expect(leerBoleta(["CONSTANCIA DE DEPOSITO CTS", "PERIODO NOVIEMBRE 2025 - ABRIL 2026", "CTS 900.00"].map(l), hoy)).toMatchObject({ Tipo: "C", Mes: "2026-05", Ingresos: 900 });
  });
  it("la mensual sigue siendo mensual aunque nombre la CTS o pague la gratificacion junto al sueldo", () => {
    expect(leerBoleta(["BOLETA DE PAGO JULIO 2026", "CUENTA CTS: BANCO DEMO 0011", "CTS", "DIAS LABORADOS 30", "SUELDO BASICO 2,000.00", "GRATIFICACION 2,000.00", "TOTAL INGRESOS 4,000.00"].map(l), hoy))
      .toMatchObject({ Tipo: "M", Mes: "2026-07", Ingresos: 4000 });
    expect(leerBoleta(["BOLETA DE PAGO MARZO 2026", "SUELDO BASICO 2,000.00", "TOTAL INGRESOS 2,000.00", "PROVISION CTS 194.40 PROVISION GRATIFICACION 333.33"].map(l), hoy)).toMatchObject({ Tipo: "M", Ingresos: 2000 });
  });
});

it("reconoce la compra que ya entro por sus cuotas", () => {
  const compra = { Fecha: "2026-03-10", Monto: 600, Descripcion: "TIENDAS DEMOMARKET LIMA" };
  const con = (Descripcion: string, Monto: number, Fecha: string) => cuotaDeCompra(compra, [{ Descripcion, Monto, Fecha, categoria: { Tipo: "G" } }]);
  expect(con("DEMOMARKET 01/06", 100, "2026-03-10")).toBeDefined();
  expect(con("DEMOMARKET 03/06", 108.5, "2026-05-10")).toBeDefined(); // con intereses
  for (const [d, m, f] of [["DEMOMARKET", 100, "2026-03-10"], ["OTROLUGAR 01/06", 100, "2026-03-10"], ["DEMOMARKET 01/06", 50, "2026-03-10"], ["DEMOMARKET 01/06", 100, "2026-09-10"], ["DEMOMARKET 02/06", 100, "2026-02-10"], ["TIENDAS LIMA 01/06", 100, "2026-03-10"]] as const) expect(con(d, m, f), d).toBeUndefined();
});

/** Excel del banco: [fecha, descripcion, monto] */
const excel = (...filas: [string, string, number][]) => lineasDeTabla([["Fecha", "Descripción", "Monto"], ...filas]);
describe("signos del Excel de una tarjeta de credito", () => {
  const tipos = (e: ReturnType<typeof leerEstado>) => e.consumos.map((c) => `${c.Descripcion} ${c.tipo}`);
  it("compras en negativo y pagos en positivo", () => {
    const e = leerEstado(excel(["28/12/2026", "PAGO BANCA MOVIL", 1000], ["27/12/2026", "BODEGA LUNA", -20], ["26/12/2026", "COMISION MENSUAL", -5], ["25/12/2026", "TIENDA SOL", 30]), hoy);
    expect(e.signos).toBe("invertido");
    expect(tipos(e)).toEqual(["PAGO BANCA MOVIL abono", "BODEGA LUNA compra", "COMISION MENSUAL cargo", "TIENDA SOL abono"]);
    expect(e.consumos[1].Monto).toBe(20);
  });
  it("compras en positivo y pagos en negativo, con una devolucion", () => {
    const e = leerEstado(excel(["28/12/2026", "PAGO BANCA MOVIL", -1000], ["27/12/2026", "BODEGA LUNA", 20], ["26/12/2026", "TIENDA SOL", -30]), hoy);
    expect([e.signos, ...tipos(e)]).toEqual(["normal", "PAGO BANCA MOVIL abono", "BODEGA LUNA compra", "TIENDA SOL abono"]);
  });
  it("si no alcanza para saberlo pregunta, y respeta lo que diga la persona", () => {
    const filas = excel(["27/12/2026", "BODEGA LUNA", 20], ["26/12/2026", "TIENDA SOL", -30]);
    expect(leerEstado(filas, hoy).signos).toBe("dudoso");
    expect(tipos(leerEstado(filas, hoy, false, true))).toEqual(["BODEGA LUNA abono", "TIENDA SOL compra"]);
    expect(leerEstado(filas, hoy, false, false)).toMatchObject({ signos: "normal", consumos: [{ tipo: "compra" }, { tipo: "abono" }] });
  });
  it("lo ultimo en positivo es una compra por procesar, no una devolucion", () => {
    const filas: [string, string, number][] = [["29/12/2026", "FONDA ROSA", 10], ["28/12/2026", "PAGO BANCA MOVIL", 1000], ["23/12/2026", "TIENDA SOL", 41.5], ["23/12/2026", "BODEGA LUNA", -20], ["22/12/2026", "TIENDA MAR", -30], ["21/12/2026", "TIENDA SOL", 15]];
    const e = leerEstado(excel(...filas), hoy);
    expect([e.signos, ...tipos(e)]).toEqual(["invertido", "FONDA ROSA compra", "PAGO BANCA MOVIL abono", "TIENDA SOL compra", "BODEGA LUNA compra", "TIENDA MAR compra", "TIENDA SOL abono"]);
    expect(e.consumos.map((c) => !!c.porProcesar)).toEqual([true, false, true, false, false, false]);
    // Aunque haya mas por procesar que procesadas
    const pocas = leerEstado(excel(...filas.slice(0, 4)), hoy);
    expect(pocas.consumos.map((c) => c.tipo)).toEqual(["compra", "abono", "compra", "compra"]);
  });
  it("lo positivo que repite una compra es su devolucion", () => {
    const e = leerEstado(excel(["28/12/2026", "PAGO BANCA MOVIL", 1000], ["27/12/2026", "BODEGA LUNA", 20], ["26/12/2026", "BODEGA LUNA", -20]), hoy);
    expect(e.consumos.map((c) => c.tipo)).toEqual(["abono", "abono", "compra"]);
  });
  it("sin pagos que lo aclaren, pregunta; y acepta que todas sean compras", () => {
    const filas = excel(["29/12/2026", "FONDA ROSA", 10], ["28/12/2026", "TIENDA SOL", 5], ["27/12/2026", "KIOSKO UNO", 7], ["23/12/2026", "BODEGA LUNA", -20], ["22/12/2026", "TIENDA MAR", -30]);
    expect(leerEstado(filas, hoy).signos).toBe("dudoso");
    expect(new Set(leerEstado(filas, hoy, false, "todas").consumos.map((c) => c.tipo))).toEqual(new Set(["compra"]));
  });
  it("la compra completa ya esta si el estado la cobra por cuotas", () => {
    const cuota = { Id: 1, Fecha: "2026-12-20", Monto: 23.83, Descripcion: "MP*TELEFONOSU 01/06", TarjetaId: 1, categoria: { Tipo: "G" } };
    const { consumos } = leerEstado(excel(["20/12/2026", "MP*TELEFONOSUR LIMA PE", 143]), hoy);
    expect(coincidencias(consumos, [cuota]).get(0)).toBe(cuota);
    expect(porCorregir(consumos, [cuota], 1).size).toBe(0);
  });
  it("en una cuenta de ahorros no cambia nada", () => {
    expect(leerEstado(excel(["27/12/2026", "BODEGA LUNA", -20], ["26/12/2026", "TIENDA SOL", -30]), hoy, true)).toMatchObject({ signos: "normal", consumos: [{ tipo: "compra" }, { tipo: "compra" }] });
  });
});

describe("un pago de tarjeta no es una compra", () => {
  const compra = { Id: 1, Fecha: "2026-12-01", Monto: 28.75, Descripcion: "OPERADOR APP MOVIL LIMA", TarjetaId: 1, categoria: { Tipo: "G" } };
  it("nunca corrige una compra parecida, aunque llegue mal leido", () => {
    for (const tipo of ["abono", "compra"] as const)
      expect(porCorregir([{ Fecha: "2026-11-30", Descripcion: "PAGO BANCA MOVIL", Monto: 1000, Moneda: "PEN", tipo, cuota: null }], [{ ...compra, Fecha: "2026-11-30" }], 1).size).toBe(0);
  });
  it("el pago dirigido a cuotas tambien es un pago", () => {
    const e = leerEstado(excel(["31/12/2026", "TIENDA SOL", -14.9], ["28/12/2026", "PAGO DIRIG. BM  000001", 800]), hoy);
    expect(e.consumos.map((c) => [c.tipo, esPagoTarjeta(c.Descripcion)])).toEqual([["compra", false], ["abono", true]]);
  });
  it("sin signo tambien es un pago", () => {
    expect(leerEstado(excel(["28/12/2026", "PAGO BANCA MOVIL", 1000], ["27/12/2026", "BODEGA LUNA", 20]), hoy).consumos.map((c) => c.tipo)).toEqual(["abono", "compra"]);
  });
  it("dos comercios que solo comparten «MOVIL» son distintos", () => {
    const c = [{ Fecha: "2026-12-01", Descripcion: "RECARGA MOVIL SUR", Monto: 10, Moneda: "PEN" as const, tipo: "compra" as const, cuota: null }];
    expect(porCorregir(c, [compra], 1).size).toBe(0);
  });
});
