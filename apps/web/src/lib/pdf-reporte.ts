/* Reporte en PDF: resumen en la primera hoja y, despues, el detalle de ingresos y gastos.
   Solo dibuja; los numeros vienen ya calculados en `Reporte`. Medidas en milimetros (A4). */
import { esPagoTarjeta } from "@cf/shared";
import { jsPDF } from "jspdf";

import { formatMoney } from "@/lib/format";
import type { Grupo, Reporte } from "@/lib/reporte";
import { BARRAS, CURVA, LETRA, MARCO } from "@/lib/marca";

type Rgb = [number, number, number];
const TINTA: Rgb = [28, 28, 30];
const GRIS: Rgb = [98, 98, 104];
const AZUL: Rgb = [58, 88, 184];
const MARINO: Rgb = [42, 62, 122];
const VERDE: Rgb = [14, 130, 88];
const LINEA: Rgb = [190, 199, 232];
const FILA: Rgb = [244, 245, 251];
const TOTAL: Rgb = [223, 228, 244];

const HOJA = 210;
const BORDE = 9;
const ANCHO = HOJA - BORDE * 2;
const FIN = 280;
const RADIO = 4;

type Trozo = [texto: string, resaltado?: boolean];
type Columna = { nombre: string; /** Desde el borde de la tabla; si va a la derecha, donde termina */ x: number; ancho: number; derecha?: boolean; color?: Rgb };

export function crearPdf(r: Reporte, usuario: string): Blob {
  const doc = new jsPDF();
  const adorno = dibujarAdorno();
  const dia = (f: string) => f.split("-").reverse().join("/");
  let y = 0;

  const letra = (tam: number, color: Rgb, estilo: "normal" | "bold" = "normal", fuente: "helvetica" | "times" = "helvetica") =>
    doc.setFont(fuente, estilo).setFontSize(tam).setTextColor(...color);
  const fondo = () => { if (adorno) doc.addImage(adorno, "PNG", HOJA - 62, 0, 62, 100, "adorno", "FAST"); };
  const hoja = () => { doc.addPage(); fondo(); y = 16; };

  /** Una linea con partes resaltadas en azul */
  function mixto(trozos: Trozo[], x: number, alto: number, tam: number, centrado = false) {
    const medir = ([t, fuerte]: Trozo) => letra(tam, GRIS, fuerte ? "bold" : "normal").getTextWidth(t);
    let en = centrado ? x - trozos.reduce((s, t) => s + medir(t), 0) / 2 : x;
    for (const t of trozos) {
      const ancho = medir(t);
      letra(tam, t[1] ? AZUL : GRIS, t[1] ? "bold" : "normal").text(t[0], en, alto);
      en += ancho;
    }
  }

  /** Tabla redondeada con titulo, filas alternadas y total. Si no entra, sigue en otra hoja con su encabezado. */
  function tabla(titulo: string, columnas: Columna[], filas: string[][], total: string[]) {
    const [TITULO, CABEZA, PIE] = [11, 9.5, 10];
    const partidas = filas.map((f) => {
      letra(8.5, GRIS);
      const celdas = f.map((t, i) => doc.splitTextToSize(t, columnas[i].ancho) as string[]);
      return { celdas, alto: Math.max(...celdas.map((c) => c.length)) * 3.8 + 4.6 };
    });
    if (y + TITULO + CABEZA + (partidas[0]?.alto ?? 0) + PIE > FIN) hoja();
    const escribir = (textos: string[], alto: number, color?: Rgb) => textos.forEach((t, i) => {
      if (color) doc.setTextColor(...color);
      doc.text(t, BORDE + columnas[i].x, alto, { align: columnas[i].derecha ? "right" : "left" });
    });
    for (let i = 0, primera = true; primera || i < partidas.length; primera = false) {
      const cabecera = (primera ? TITULO : 0) + CABEZA;
      const desde = i;
      let alto = cabecera;
      while (i < partidas.length && y + alto + partidas[i].alto + (i === partidas.length - 1 ? PIE : 0) <= FIN) alto += partidas[i++].alto;
      if (i === desde && i < partidas.length) alto += partidas[i++].alto; // una fila mas alta que la hoja: igual avanza
      const ultima = i === partidas.length;
      if (ultima) alto += PIE;

      doc.saveGraphicsState();
      doc.roundedRect(BORDE, y, ANCHO, alto, RADIO, RADIO, null).clip().discardPath();
      doc.setFillColor(255, 255, 255).rect(BORDE, y, ANCHO, alto, "F");
      doc.setDrawColor(...LINEA).setLineWidth(0.2);
      let en = y;
      if (primera) {
        doc.setFillColor(...FILA).rect(BORDE, en, ANCHO, TITULO, "F");
        letra(12.5, AZUL, "normal", "times").text(titulo, HOJA / 2, en + 7, { align: "center" });
        en += TITULO;
        doc.line(BORDE, en, HOJA - BORDE, en);
      }
      letra(8.5, TINTA, "bold");
      escribir(columnas.map((c) => c.nombre), en + 6);
      en += CABEZA;
      partidas.slice(desde, i).forEach((f, k) => {
        if ((desde + k) % 2 === 0) doc.setFillColor(...FILA).rect(BORDE, en, ANCHO, f.alto, "F");
        doc.line(BORDE, en, HOJA - BORDE, en);
        f.celdas.forEach((c, n) => letra(8.5, columnas[n].color ?? GRIS).text(c, BORDE + columnas[n].x, en + 5.3, { align: columnas[n].derecha ? "right" : "left", lineHeightFactor: 1.27 }));
        en += f.alto;
      });
      if (ultima) {
        doc.setFillColor(...TOTAL).rect(BORDE, en, ANCHO, PIE, "F");
        letra(9.5, MARINO, "bold");
        escribir(total, en + 6.4);
      }
      doc.restoreGraphicsState();
      doc.setDrawColor(...LINEA).setLineWidth(0.25).roundedRect(BORDE, y, ANCHO, alto, RADIO, RADIO, "S");
      y += alto + 8;
      if (!ultima) hoja();
    }
  }

  function nota(titulo: string, texto: string) {
    letra(9, GRIS);
    const lineas = doc.splitTextToSize(texto, ANCHO - 12) as string[];
    if (y + 5 + lineas.length * 4.2 > FIN) hoja();
    doc.setFillColor(...AZUL).circle(BORDE + 2.6, y + 1.4, 2.3, "F");
    letra(8, [255, 255, 255], "bold").text("i", BORDE + 2.6, y + 2.4, { align: "center" });
    letra(9, TINTA, "bold").text(titulo, BORDE + 8, y + 2.5);
    letra(9, GRIS).text(lineas, BORDE + 8, y + 7, { lineHeightFactor: 1.3 });
    y += 8 + lineas.length * 4.2;
  }

  /* ---- Hoja 1: el resumen ---- */
  fondo();
  logo(doc, HOJA / 2 - 23, 15);
  letra(14, [10, 34, 64], "bold").text("Finanzas", HOJA / 2 - 10, 22.2);
  const trasNombre = HOJA / 2 - 10 + doc.getTextWidth("Finanzas");
  letra(14, [35, 135, 26], "bold").text("Don", trasNombre, 22.2);
  const nombre = usuario.trim().split(/\s+/)[0];
  letra(20, TINTA, "normal", "times").text(nombre ? `¡Hola, ${nombre}!` : "Su reporte", HOJA / 2, 43, { align: "center" });
  mixto([["Este es su "], ["reporte de finanzas", true], [", con lo que recibió y lo que gastó"]], HOJA / 2, 54, 11, true);
  mixto([["del "], [dia(r.desde), true], [" al "], [dia(r.hasta), true]], HOJA / 2, 60, 11, true);

  doc.setFillColor(240, 240, 241).roundedRect(BORDE, 70, ANCHO, 28, RADIO, RADIO, "F");
  const cifras: [Trozo[], string, number][] = [
    [[["Lo que "], ["recibió", true]], "en el periodo:", r.ingresos],
    [[["Lo que "], ["gastó", true]], "en el periodo:", r.gastos],
    [[["Su "], ["balance", true]], "ingresos menos gastos:", r.balance],
  ];
  cifras.forEach(([titulo, detalle, valor], i) => {
    const x = BORDE + 10 + i * (ANCHO / 3);
    mixto(titulo, x, 78.5, 10);
    letra(10, GRIS).text(detalle, x, 83);
    letra(14, TINTA, "bold").text(formatMoney(valor), x, 92);
  });
  y = 107;

  const parte = (n: number) => (r.gastos ? `${Math.round((n / r.gastos) * 100)} %` : "");
  const grupos = (titulo: string, columna: string, lista: Grupo[]) => lista.length && tabla(titulo,
    [{ nombre: columna, x: 7, ancho: 80 }, { nombre: "MOVIMIENTOS", x: 118, ancho: 25, derecha: true }, { nombre: "DEL TOTAL", x: 150, ancho: 25, derecha: true }, { nombre: "SOLES", x: ANCHO - 7, ancho: 32, derecha: true, color: TINTA }],
    lista.map((g) => [g.nombre, String(g.cuantos), parte(g.total), soles(g.total)]),
    ["TOTAL", String(lista.reduce((s, g) => s + g.cuantos, 0)), "100 %", soles(r.gastos)]);
  grupos("En qué gastó", "CATEGORÍA", r.categorias);
  grupos("Con qué pagó", "MEDIO DE PAGO", r.medios);

  const pagos = r.filas.filter((f) => f.tipo === "Gasto" && esPagoTarjeta(f.descripcion)).reduce((s, f) => s + f.monto, 0);
  if (pagos) nota("Pagos de tarjeta", `Los gastos incluyen ${formatMoney(pagos)} en pagos de tarjeta. Si las compras que pagó también están registradas, ese dinero se está restando dos veces.`);

  /* ---- Despues: el detalle ---- */
  hoja();
  letra(20, TINTA, "normal", "times").text("Detalle de movimientos", HOJA / 2, 27, { align: "center" });
  mixto([["Del "], [dia(r.desde), true], [" al "], [dia(r.hasta), true]], HOJA / 2, 36, 11, true);
  y = 48;
  const de = (tipo: "Ingreso" | "Gasto") => r.filas.filter((f) => f.tipo === tipo);
  const fecha: Columna = { nombre: "FECHA", x: 7, ancho: 22 };
  if (de("Ingreso").length) tabla("Ingresos",
    [fecha, { nombre: "DESCRIPCIÓN", x: 32, ancho: 75 }, { nombre: "CATEGORÍA", x: 112, ancho: 40 }, { nombre: "SOLES", x: ANCHO - 7, ancho: 30, derecha: true, color: VERDE }],
    de("Ingreso").map((f) => [dia(f.fecha), f.descripcion || f.categoria, f.categoria, soles(f.monto)]), ["SUBTOTAL", "", "", soles(r.ingresos)]);
  if (de("Gasto").length) tabla("Gastos",
    [fecha, { nombre: "DESCRIPCIÓN", x: 32, ancho: 58 }, { nombre: "CATEGORÍA", x: 93, ancho: 30 }, { nombre: "PAGADO CON", x: 126, ancho: 36 }, { nombre: "SOLES", x: ANCHO - 7, ancho: 24, derecha: true, color: TINTA }],
    de("Gasto").map((f) => [dia(f.fecha), f.descripcion || f.categoria, f.categoria, f.medio, soles(f.monto)]), ["SUBTOTAL", "", "", "", soles(r.gastos)]);

  const paginas = doc.getNumberOfPages();
  for (let i = 1; i <= paginas; i++) {
    doc.setPage(i);
    letra(8, GRIS).text("Calculado con lo registrado en FinanzasDon. No es un documento bancario.", BORDE, 289);
    doc.text(`Página ${i} de ${paginas}`, HOJA - BORDE, 289, { align: "right" });
  }
  return doc.output("blob");
}

const soles = (n: number) => n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** El simbolo del menu, como imagen por su degradado */
function logo(doc: jsPDF, x: number, y: number) {
  const lienzo = document.createElement("canvas");
  Object.assign(lienzo, { width: MARCO.ancho * 2, height: MARCO.alto * 2 });
  const c = lienzo.getContext("2d");
  if (!c) return;
  c.scale(2, 2);
  c.translate(-MARCO.x, -MARCO.y);
  const pintar = (color: string | CanvasGradient, trazos: string[]) => {
    c.fillStyle = color;
    for (const t of trazos) c.fill(new Path2D(t));
  };
  const verde = c.createLinearGradient(0, 611, 0, 737);
  verde.addColorStop(0, "#69c33d");
  verde.addColorStop(1, "#2c9a1c");
  pintar("#0a3158", LETRA);
  pintar(verde, BARRAS);
  pintar("#2b9a1f", [CURVA]);
  doc.addImage(lienzo.toDataURL("image/png"), "PNG", x, y, 10, (10 * MARCO.alto) / MARCO.ancho);
}

/** Esa linea, gruesa y en degradado, en la esquina de cada hoja. jsPDF no dibuja degradados: va como imagen. */
function dibujarAdorno(): string | null {
  const lienzo = document.createElement("canvas");
  Object.assign(lienzo, { width: 620, height: 1000 });
  const c = lienzo.getContext("2d");
  if (!c) return null;
  const trazo = (puntos: [number, number][], de: string, a: string) => {
    const g = c.createLinearGradient(puntos[0][0], puntos[0][1], puntos.at(-1)![0], puntos.at(-1)![1]);
    g.addColorStop(0, de);
    g.addColorStop(1, a);
    Object.assign(c, { strokeStyle: g, lineWidth: 120, lineCap: "round", lineJoin: "round" });
    c.beginPath();
    puntos.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
    c.stroke();
  };
  trazo([[330, 130], [760, -300]], "#d3d6e2", "#f4f4f6");
  trazo([[240, 560], [400, 400], [500, 500], [760, 240]], "#7b8edb", "#6cbbdf");
  return lienzo.toDataURL("image/png");
}
