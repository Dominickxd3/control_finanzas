import { describe, expect, it } from "vitest";
import { leerEstadoBancario, PLANTILLAS_BANCARIAS, puedeImportarPdfAutomatico, reconocerEstadoBancario } from "./plantillas.js";
import { importeCentimos } from "./importe.js";
import type { Linea } from "../documentos.js";

const hoy=new Date(2027,0,31);
const fila=(s:string,pagina=1):Linea=>{
  const trozos=s.split("|").map((p,i)=>{
    const [texto,fin=""+(100+i*80)]=p.split("@");
    return {texto,x:Number(fin)-30,fin:Number(fin),y:100,alto:10};
  });
  return {texto:trozos.map(t=>t.texto).join(" "),trozos,pagina,anchoPagina:600,altoPagina:800,rotacion:0,y:100};
};
const filas=(xs:string[],pagina=1)=>xs.map(s=>fila(s,pagina));
const bcp=()=>filas([
  "Estado de Cuenta Tarjeta Visa BCP","Ciclo de Facturación","Número de tarjeta Del Al (día de cierre)",
  "4000-00XX-XXXX-0001 26/12/26 25/01/27","Fecha límite de pago","20/02/27",
  "Línea de crédito S/ - Línea utilizada S/ = Crédito disponible S/","5,000 1,000.00 4,000.00",
  "Pago mínimo S/ Pago total S/","15.00 90.00",
  "Fecha@70|Soles@470|Dólares@550",
  "SALDO ANTERIOR@300|100.00@470|10.00@550",
  "28Dic@65|27Dic@112|PAGO BANCA MOVIL@300|50.00-@470|10.00-@550",
  "01Ene@65|01Ene@112|LIBRERIA FICTICIA@300|25.00@470|3.00@550",
  "01Ene@65|01Ene@112|LIBRERIA FICTICIA@300|25.00@470|3.00@550",
  "02Ene@65|02Ene@112|DEVOLUCION LIBRERIA@300|15.00-@470|0.00@550",
  "GASTO MENSUAL POR SEGURO@300|5.00@470|0.00@550",
  "MONTO TOTAL FACTURADO@300|90.00@470|6.00@550",
]);
const ib=()=>filas([
  "Interbank estado de cuenta","Periodo del 26/12/2026 al cierre de 25/01/2027",
  "Fecha límite de pago 20/02/2027","Pago mínimo S/ 10.00","Pago total S/ 84.00",
  "Fecha@70|S/@470|US$@550","SALDO ANTERIOR@300|100.00@470|10.00@550",
  "PAGOS REALIZADOS","28-Dic@65|ABONO MOVIL@300|50.00@470|10.00@550","SUBTOTAL@300|50.00@470|10.00@550",
  "TUS CONSUMOS","01-Ene@65|COMERCIO DEMO@300|30.00@470|8.00@550","SUBTOTAL@300|30.00@470|8.00@550",
  "OTROS COBROS","05-Ene@65|SEGURO DEMO@300|4.00@470|0.00@550","SUBTOTAL@300|4.00@470|0.00@550",
  "TOTAL FACTURADO@300|84.00@470|8.00@550",
]);
const promover=()=>PLANTILLAS_BANCARIAS.map(p=>({...p,muestras:"verificadas" as const}));

describe("motor posicional (documentos ficticios)",()=>{
  it("BCP: reconoce dos fechas, ambas monedas, duplicados legítimos, seguro y devolución",()=>{
    const {estado,reconocimiento,posicional}=leerEstadoBancario(bcp(),hoy,false);
    expect(reconocimiento.tabla?.observaciones).toEqual([]);
    expect(posicional).toBe(true);
    expect(estado.consumos.map(c=>[c.Moneda,c.Monto,c.naturaleza])).toEqual([
      ["PEN",50,"pago"],["USD",10,"pago"],["PEN",25,"compra"],["USD",3,"compra"],["PEN",25,"compra"],["USD",3,"compra"],["PEN",15,"devolucion"],["PEN",5,"cargo"],
    ]);
    expect(estado.consumos[0]).toMatchObject({Fecha:"2026-12-27",fechaProceso:"2026-12-28",origen:{pagina:1}});
    expect(estado.total).toEqual({banco:90,leido:90,coincide:true});
    expect(reconocimiento.tabla?.cuadre).toMatchObject([{moneda:"PEN",calculado:9000},{moneda:"USD",calculado:600}]);
    expect(puedeImportarPdfAutomatico(reconocimiento,posicional,false)).toBe(false);
  });
  it("Interbank: secciones, subtotales y fechas que cruzan el año",()=>{
    const {estado,reconocimiento,posicional}=leerEstadoBancario(ib(),hoy,false);
    expect(reconocimiento.tabla?.observaciones).toEqual([]);
    expect(posicional).toBe(true);
    expect(estado.consumos.map(c=>[c.Fecha,c.Moneda,c.Monto,c.naturaleza])).toEqual([
      ["2026-12-28","PEN",50,"pago"],["2026-12-28","USD",10,"pago"],["2027-01-01","PEN",30,"compra"],["2027-01-01","USD",8,"compra"],["2027-01-05","PEN",4,"cargo"],
    ]);
  });
  it("reconoce encabezados repetidos en otra página y posiciones normalizadas",()=>{
    const doc=bcp();
    const segunda=doc.splice(14).map(l=>({...l,pagina:2,anchoPagina:1200,trozos:l.trozos.map(t=>({...t,x:t.x*2,fin:t.fin*2}))}));
    const cab=fila("Fecha@140|Soles@940|Dólares@1100",2); cab.anchoPagina=1200;
    const r=reconocerEstadoBancario([...doc,cab,...segunda]);
    expect(r.tabla?.completa).toBe(true);
    expect(r.tabla?.movimientos.at(-1)?.origen?.pagina).toBe(2);
  });
  it("bloquea descuadre USD aunque PEN coincida y faltantes de resumen",()=>{
    const doc=bcp();
    doc[doc.length-1]=fila("MONTO TOTAL FACTURADO@300|90.00@470|7.00@550");
    expect(reconocerEstadoBancario(doc).tabla?.cuadre.map(c=>c.coincide)).toEqual([true,false]);
    const previo=leerEstadoBancario(doc,hoy,false);
    expect(previo.posicional).toBe(true); // conservar las dos monedas aunque el saldo no cuadre
    expect(previo.estado.consumos.filter(c=>c.Moneda==="USD")).toHaveLength(3);
    expect(previo.estado.total?.coincide).toBe(false);
    expect(previo.estado.periodos[0].linea).toBeNull();
    const sin=bcp().filter(l=>!l.texto.includes("Fecha límite")&&!l.texto.includes("20/02/27"));
    expect(reconocerEstadoBancario(sin).resumenValido).toBe(false);
  });
  it("subtotal incorrecto, columna ausente, fecha inválida y una página sin texto no pueden pasar",()=>{
    const doc=ib();doc[9]=fila("SUBTOTAL@300|49.00@470|10.00@550");
    expect(reconocerEstadoBancario(doc).tabla?.completa).toBe(false);
    const sin=bcp();sin[11]=fila("SALDO ANTERIOR@300|100.00@470");
    expect(reconocerEstadoBancario(sin).tabla?.completa).toBe(false);
    const inval=bcp();inval[13]=fila("31Feb@65|31Feb@112|LIBRERIA FICTICIA@300|25.00@470|3.00@550");
    expect(reconocerEstadoBancario(inval).tabla?.completa).toBe(false);
    const esc=bcp();esc[0].paginasSinTexto=[3];
    expect(reconocerEstadoBancario(esc).tabla?.completa).toBe(false);
  });
  it("no valida una cuota agregada, movimientos posteriores al total ni documentos multicíclo",()=>{
    const doc=bcp();
    expect(reconocerEstadoBancario([...doc,fila("03Ene@65|03Ene@112|TIENDA@300|5.00@470")]).tabla?.completa).toBe(false);
    expect(reconocerEstadoBancario([...doc,...doc]).tabla?.completa).toBe(false);
    doc[13]=fila("01Ene@65|01Ene@112|CUOTA DEL MES@300|25.00@470|3.00@550");
    expect(reconocerEstadoBancario(doc).tabla?.completa).toBe(false);
  });
  it("BCP: reemplaza el agregado de cuotas por su detalle, sin contar dos veces",()=>{
    const doc=bcp();
    doc[13]=fila("01Ene@65|01Ene@112|CUOTA DEL MES@300|25.00@470|3.00@550");
    const detalle=[
      fila("25Ene@65|13Dic@112|COMERCIO CUOTAS 100.00 02/04 0.00 % 25.00 0.00@360|25.00@470"),
      fila("25Ene@65|20Dic@112|COMERCIO USD 12.00 02/04 0.00 % 3.00 0.00@360|3.00@550"),
    ];
    const r=leerEstadoBancario([...doc,...detalle],hoy,false);
    expect(r.reconocimiento.tabla?.observaciones).toEqual([]);
    expect(r.estado.consumos.filter(c=>c.cuota)).toMatchObject([
      {Monto:25,Moneda:"PEN",cuota:"2/4",fechaOperacion:"2026-12-13"},
      {Monto:3,Moneda:"USD",cuota:"2/4",fechaOperacion:"2026-12-20"},
    ]);
    expect(r.estado.consumos.some(c=>c.Descripcion==="CUOTA DEL MES")).toBe(false);
    expect(reconocerEstadoBancario([...doc,detalle[0]]).tabla?.completa).toBe(false);
  });
  it("las reglas de autorización sólo admiten un perfil promovido, completo y específico",()=>{
    const r=leerEstadoBancario(bcp(),hoy,false,promover());
    expect(puedeImportarPdfAutomatico(r.reconocimiento,r.posicional,false)).toBe(true);
    expect(puedeImportarPdfAutomatico(r.reconocimiento,r.posicional,true)).toBe(false);
    const desconocido=leerEstadoBancario(filas(["01/01/2027 TIENDA 5.00","TOTAL A PAGAR 5.00"]),hoy,false);
    expect(desconocido.estado.consumos.length).toBe(1);
    expect(puedeImportarPdfAutomatico(desconocido.reconocimiento,desconocido.posicional,false)).toBe(false);
  });
  it("céntimos exactos, formatos negativos y números inválidos",()=>{
    expect(["1,234.56",".96","1.234,56","(15.90)","15.90-","15.90 CR","0.00","10.001","1,23.45"].map(s=>importeCentimos(s))).toEqual([123456,96,123456,-1590,-1590,-1590,0,null,null]);
  });
});
