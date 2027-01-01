import { describe, expect, it } from "vitest";
import { billeteraYape, esOtroEnvio, leerAvisoBcp, leerAvisoYape, mismaCuenta, unirCorreos, internosDelBuzon, type AvisoInterno } from "./correos.js";

const retiro = "Realizaste un retiro de S/ 25.00 en tu wardadito Pagar tarjeta.\nMontos\nTotal retirado\tS/ 25.00\nDatos de la operación\nOperación realizada\tRetiro\nFecha y hora\t9 de setiembre de 2026 - 20:03:26\nOrigen\tWardadito Pagar tarjeta\nDestino\tAHOR. *************011\n¿No reconoces esta operación?";
const pago = "Realizaste un pago dirigido de S/ 1130.50 hacia tu VISA Light.\n\nMonto pagado\n\nS/ 1130.50\n\nOperación realizada\n\nPago dirigido\n\nFecha y hora\n\n28/12/2026 - 07:03 p. m.\n\nPagado a\n\nVISA Light\n**** 1111\n\nDesde\n\nCUENTAS DE AHORRO\n**** 5011";

describe("avisos del banco", () => {
  it("lee el retiro del Wardadito y el pago de tarjeta", () => {
    expect(leerAvisoBcp(retiro)).toEqual({ tipo: "saca", Fecha: "2026-09-09", Hora: "20:03", Monto: 25, Cuenta: "011", Tarjeta: null, Detalle: "PAGAR TARJETA" });
    expect(leerAvisoBcp(pago)).toEqual({ tipo: "tarjeta", Fecha: "2026-12-28", Hora: "19:03", Monto: 1130.5, Cuenta: "5011", Tarjeta: "1111", Detalle: "VISA LIGHT" });
  });
  it("lee el pago de tarjeta propia, que trae ademas el tipo de pago", () => {
    const propia = pago.replace("Pago dirigido", "Pago de Tarjeta Propia BCP").replace("**** 1111", "**** 1111\nTipo de pago\nPago total");
    expect(leerAvisoBcp(propia)).toEqual(leerAvisoBcp(pago));
    expect(leerAvisoBcp(propia)).toMatchObject({ tipo: "tarjeta", Tarjeta: "1111", Cuenta: "5011" });
  });

  it("lee el Yapeo a celular y el pago con QR como un gasto de la cuenta", () => {
    const envio = (operacion: string, a: string) => `Realizaste un yapeo a celular de S/ 12.50 desde tu Cuenta de Ahorro Soles.\nMontos\nMonto enviado\nS/ 12.50\nOperación realizada\n${operacion}\nFecha y hora\n05 de noviembre de 2026 - 01:20 PM\nEnviado a\n${a}\nDestino\nYape\nDesde\nCuenta de Ahorro\n**** 5011\nMoneda\nSoles\nMensaje\nCanal\nBanca Móvil BCP`;
    const datos = { tipo: "envio", Fecha: "2026-11-05", Hora: "13:20", Monto: 12.5, Cuenta: "5011", Tarjeta: null };
    expect(leerAvisoBcp(envio("Yapeo a celular", "Rosa Prueba Demo\n*** **1 234"))).toEqual({ ...datos, Detalle: "ROSA PRUEBA DEMO" });
    expect(leerAvisoBcp(envio("Pago con QR", "Bodega Demo"))).toEqual({ ...datos, Detalle: "BODEGA DEMO" });
  });

  it("lee el aviso de cada yapeo", () => {
    const yape = (monto: string, fecha: string, a: string) => `¡Hola, Ana Demo P.! ¡Acabas de yapear exitosamente! Monto de Yapeo* S/ ${monto} Yapero Ana Demo P. Tu número de celular xxxxxx123 Fecha y Hora de la operación ${fecha} - 07:21 p. m. Celular del beneficiario Nombre del beneficiario ${a} Nº de operación 0123456 *Por tu seguridad, te notificaremos por cada yapeo que realices.`;
    const base = { tipo: "envio", Hora: "19:21", Cuenta: null, Tarjeta: "YAPE" };
    expect(leerAvisoYape(yape("1.00", "29 diciembre 2026", "Elena Qui*"))).toEqual({ ...base, Fecha: "2026-12-29", Monto: 1, Detalle: "ELENA QUI" });
    expect(leerAvisoYape(yape("1,250.50", "05 setiembre 2026", "IZI*DEMO"))).toEqual({ ...base, Fecha: "2026-09-05", Monto: 1250.5, Detalle: "IZI*DEMO" });
    expect(leerAvisoYape(yape("3", "05 ene. 2026", "Rosa Dem*"))).toMatchObject({ Fecha: "2026-01-05", Monto: 3 });
    for (const x of [yape("1.00", "29 brumario 2026", "Elena Qui*"), yape("", "29 diciembre 2026", "x y"), "¡Te damos la bienvenida a Yape! S/ 5.00"]) expect(leerAvisoYape(x)).toBeNull();
    const b = (Id: number, Banco: string, Tipo = "B") => ({ Id, Banco, Tipo });
    expect([billeteraYape([b(1, "Yape"), b(2, "Plin")])?.Id, billeteraYape([b(1, "Yape"), b(2, "YAPE")]), billeteraYape([b(1, "Yape", "D")])]).toEqual([1, undefined, undefined]);
  });

  it("no confunde un Yape con el de otra persona por el mismo monto", () => {
    const otra = (Descripcion: string | null, Fecha = "2026-11-05") => esOtroEnvio({ Descripcion: "ROSA PRUEBA DEMO", Fecha: "2026-11-05" }, { Descripcion, Fecha });
    expect([otra("ROSA PRU", "2026-11-06"), otra("almuerzo", "2026-11-06"), otra("PLIN-ROSA PRUE", "2026-11-06")]).toEqual([true, false, false]); // a la misma persona, otro dia, es otro
    expect(esOtroEnvio({ Descripcion: "IZI*DEMO", Fecha: "2026-11-05" }, { Descripcion: "IZI*DEMO", Fecha: "2026-11-05" })).toBe(false);
    for (const x of ["ROSA PRU", "Rosa Pru*", "PLIN - ROSA PRUEBA", "almuerzo", "PAGO YAPE A 123456", null]) expect(otra(x), String(x)).toBe(false);
    for (const x of ["ELENA QUI", "ROSA TOR", "PLIN - LUIS DEMO"]) expect(otra(x), x).toBe(true);
  });

  it("lee el aporte al Wardadito y las compras con tarjeta", () => {
    expect(leerAvisoBcp("Total aportado\tS/ 1,234.00\nOperación realizada\tAporte voluntario\nFecha y hora\t28 de diciembre de 2026 - 18:59:11\nOrigen\tAHOR. *************022\nDestino\tWardadito pagar tarjeta de crédito\n¿No reconoces"))
      .toEqual({ tipo: "guarda", Fecha: "2026-12-28", Hora: "18:59", Monto: 1234, Cuenta: "022", Tarjeta: null, Detalle: null });
    const compra = (tipo: string, empresa: string) => `Realizaste un consumo de S/ 8.50 con tu Tarjeta de ${tipo} BCP en ${empresa}.\nMonto\nTotal del consumo\tS/ 8.50\nOperación realizada\tConsumo Tarjeta de ${tipo}\nFecha y hora\t26 de diciembre de 2026 - 08:26 AM\nNúmero de Tarjeta de ${tipo}\t************1111\nEmpresa\t${empresa}\nNúmero de operación\t0000000001`;
    expect(leerAvisoBcp(compra("Crédito", "IZI*RESTAURANTE DEMO"))).toEqual({ tipo: "consumo", Fecha: "2026-12-26", Hora: "08:26", Monto: 8.5, Cuenta: null, Tarjeta: "1111", Detalle: "IZI*RESTAURANTE DEMO" });
    expect(leerAvisoBcp(compra("Débito", "BODEGA DEMO"))).toMatchObject({ tipo: "consumo", Tarjeta: "1111", Detalle: "BODEGA DEMO" });
    expect(leerAvisoBcp(compra("Crédito", "TIENDA").replaceAll("S/", "US$"))).toBeNull();
  });
  it("no adivina: sin fecha, en dolares o de otro tipo devuelve null", () => {
    expect(leerAvisoBcp(retiro.replace("Fecha y hora", "Nota"))).toBeNull();
    expect(leerAvisoBcp(pago.replaceAll("S/", "US$"))).toBeNull();
    expect(leerAvisoBcp(pago.replace("VISA Light\n****", "SEDAPAL\n****"))).toBeNull();
    expect(leerAvisoBcp("Cambiaste tu clave. Fecha y hora 28/12/2026 - 07:03 p. m.")).toBeNull();
  });
  it("los une a lo leido del PDF sin repetirlos", () => {
    expect([mismaCuenta("011", "5011"), mismaCuenta("011", "5012")]).toEqual([true, false]);
    const tarjetas = [{ Id: 9, Tipo: "D", Cuentas: ["011"] }, { Id: 3, Tipo: "C", Ultimos4: "2222", NumerosAnteriores: ["1111"] }];
    const avisos = [retiro, pago].map((x) => leerAvisoBcp(x) as AvisoInterno);
    expect(unirCorreos({}, avisos, tarjetas)).toEqual({ 9: [{ Fecha: "2026-09-09", Hora: "20:03", Monto: 25, tipo: "saca", porCorreo: true }, { Fecha: "2026-12-28", Hora: "19:03", Monto: 1130.5, tipo: "tarjeta", tarjetaId: 3, porCorreo: true }] });
    const pdf = { 9: [{ Fecha: "2026-09-10", Monto: 25, tipo: "saca" as const }, { Fecha: "2026-12-29", Monto: 1130.5, tipo: "tarjeta" as const }] };
    expect(unirCorreos(pdf, avisos, tarjetas)).toEqual({ 9: [pdf[9][0], { ...pdf[9][1], tarjetaId: 3, porCorreo: true }] });
    expect(unirCorreos({ 9: [{ ...pdf[9][0], Fecha: "2026-09-09" }] }, [avisos[0]], tarjetas)[9]).toMatchObject([{ Hora: "20:03" }]); // el PDF no la trae
    expect(unirCorreos(pdf, [avisos[0], avisos[0]], tarjetas)[9]).toHaveLength(3); // dos retiros iguales son dos
    expect(unirCorreos({}, [avisos[1]], [tarjetas[1]])).toMatchObject({ 0: [{ tarjetaId: 3 }] });
  });
  it("el mismo pago por correo y anotado cuenta una vez; otro igual, dos", () => {
    const tarjetas = [{ Id: 9, Tipo: "D", Cuentas: ["011"] }, { Id: 3, Tipo: "C", Ultimos4: "1111" }];
    const banco = { Tipo: "T" as const, Fecha: "2026-12-28", Monto: 200, Cuenta: "011", Tarjeta: "1111", Detalle: null };
    const nota = { Id: 1, TarjetaId: 3, CuentaId: null, Fecha: "2026-12-29", Monto: 200 };
    const cuantos = (avisos: typeof banco[], notas: (typeof nota & { Otro?: boolean })[]) => Object.values(internosDelBuzon({}, avisos, notas, tarjetas)).flat().length;
    const otro = { ...nota, Id: 2, Otro: true };
    expect([cuantos([banco], []), cuantos([], [nota]), cuantos([banco], [nota])]).toEqual([1, 1, 1]);
    expect([cuantos([banco], [otro]), cuantos([], [nota, otro]), cuantos([banco], [nota, otro]), cuantos([banco, banco], [nota, otro])]).toEqual([2, 2, 2, 2]);
    expect(cuantos([{ ...banco, Monto: 100 }], [nota])).toBe(2);
  });
});
