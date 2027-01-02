import { describe, expect, it } from "vitest";
import { agruparPdf, lineasDePaginaPdf } from "./pdf-geometria";
import { leerEstadoBancario } from "@cf/shared";

const bcp = [
  ["Estado de Cuenta Tarjeta Visa BCP"],["Ciclo de Facturacion"],["Numero de tarjeta Del Al (dia de cierre)"],
  ["4000-00XX-XXXX-0001 26/12/26 25/01/27"],["Fecha limite de pago"],["20/02/27"],
  ["Linea de credito S/ - Linea utilizada S/ = Credito disponible S/"],["1,000 150.00 850.00"],
  ["Pago minimo S/ Pago total S/"],["10.00 70.00"],
  ["Fecha","Soles","Dolares"],["SALDO ANTERIOR","100.00","0.00"],
  ["28Dic 28Dic PAGO BANCA MOVIL","50.00-","0.00"],["01Ene 01Ene TIENDA DEMO","20.00","0.00"],
  ["MONTO TOTAL FACTURADO","70.00","0.00"],
];

/** PDF de una página con Courier y columnas alineadas a la derecha. */
function pdfSintetico(filas=bcp): Uint8Array {
  const lineas=filas.flatMap((fila,i)=>fila.map((t,j)=>{
    const x=j===0?30:(j===1?470:550)-t.length*6;
    return `BT /F1 10 Tf 1 0 0 1 ${x} ${760-i*23} Tm (${t.replace(/[()\\]/g,"\\$&")}) Tj ET`;
  })).join("\n");
  const objs=[
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 600 800] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>",
    `<< /Length ${lineas.length} >>\nstream\n${lineas}\nendstream`,
  ];
  let out="%PDF-1.4\n";
  const offsets=[0];
  for (const [i,obj] of objs.entries()) { offsets.push(out.length); out+=`${i+1} 0 obj\n${obj}\nendobj\n`; }
  const xref=out.length;
  out+=`xref\n0 ${offsets.length}\n0000000000 65535 f \n`+offsets.slice(1).map(n=>String(n).padStart(10,"0")+" 00000 n \n").join("")+`trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return new TextEncoder().encode(out);
}

describe("geometría PDF",()=>{
  it("ordena fragmentos, preserva coordenadas y agrupa líneas por altura",()=>{
    const filas=agruparPdf([{texto:"B",x:150,fin:160,y:100.5,alto:10},{texto:"A",x:10,fin:20,y:100,alto:10},{texto:"C",x:10,fin:20,y:113,alto:10}],2,600,800,0);
    expect(filas.map(l=>l.texto)).toEqual(["A B","C"]);
    expect(filas[0]).toMatchObject({pagina:2,anchoPagina:600,altoPagina:800,y:100,trozos:[{y:100,alto:10},{y:100.5,alto:10}]});
  });
  it("lee un PDF digital generado y lo concilia con el motor BCP",async()=>{
    // Variante legacy de PDF.js para Node; usa el mismo cálculo geométrico que el navegador.
    const pdfjs=await import("pdfjs-dist/legacy/build/pdf.mjs");
    const tarea=pdfjs.getDocument({data:pdfSintetico(),useSystemFonts:true});
    try {
      const doc=await tarea.promise, pagina=await doc.getPage(1);
      const lineas=lineasDePaginaPdf((await pagina.getTextContent()).items,pagina.getViewport({scale:1}),1,pdfjs.Util.transform);
      const {estado,reconocimiento,posicional}=leerEstadoBancario(lineas,new Date(2027,0,31),false);
      expect(lineas[0]).toMatchObject({pagina:1,anchoPagina:600,altoPagina:800});
      expect(lineas[0].trozos[0].transformacion).toHaveLength(6);
      expect(reconocimiento.tabla?.observaciones).toEqual([]);
      expect(posicional).toBe(true);
      expect(estado.consumos.map(c=>[c.Monto,c.naturaleza])).toEqual([[50,"pago"],[20,"compra"]]);
      expect(estado.total).toMatchObject({banco:70,coincide:true});
    } finally { await tarea.destroy(); }
  });
  it("lee un PDF Interbank ficticio de principio a fin, conserva ambos importes",async()=>{
    const pdfjs=await import("pdfjs-dist/legacy/build/pdf.mjs");
    const tarea=pdfjs.getDocument({data:pdfSintetico([
      ["Interbank estado de cuenta"],["Periodo del 26/12/2026 al cierre de 25/01/2027"],
      ["Fecha limite de pago 20/02/2027"],["Pago minimo S/ 10.00"],["Pago total S/ 84.00"],
      ["Fecha","S/","US$"],["SALDO ANTERIOR","100.00","10.00"],
      ["PAGOS REALIZADOS"],["28-Dic ABONO MOVIL","50.00","10.00"],["SUBTOTAL","50.00","10.00"],
      ["TUS CONSUMOS"],["01-Ene COMERCIO DEMO","30.00","8.00"],["SUBTOTAL","30.00","8.00"],
      ["OTROS COBROS"],["05-Ene SEGURO DEMO","4.00","0.00"],["SUBTOTAL","4.00","0.00"],
      ["TOTAL FACTURADO","84.00","8.00"],
    ]),useSystemFonts:true});
    try {
      const doc=await tarea.promise,pagina=await doc.getPage(1);
      const lineas=lineasDePaginaPdf((await pagina.getTextContent()).items,pagina.getViewport({scale:1}),1,pdfjs.Util.transform);
      const r=leerEstadoBancario(lineas,new Date(2027,0,31),false);
      expect(r.reconocimiento.tabla?.observaciones).toEqual([]);
      expect(r.posicional).toBe(true);
      expect(r.estado.consumos.map(c=>[c.Moneda,c.Monto,c.naturaleza])).toEqual([
        ["PEN",50,"pago"],["USD",10,"pago"],["PEN",30,"compra"],["USD",8,"compra"],["PEN",4,"cargo"],
      ]);
    } finally {await tarea.destroy();}
  });

});
