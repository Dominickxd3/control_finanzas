/* El PDF se dibuja en @cf/shared/pdf, igual para el bot de Telegram. Aqui se pintan sus dos imagenes. */
import { crearPdf as dibujar } from "@cf/shared/pdf";

import { BARRAS, CURVA, LETRA, MARCO } from "@/lib/marca";
import type { Reporte } from "@/lib/reporte";

export const imagenes = () => ({ logo: logo(), adorno: dibujarAdorno() });
export const crearPdf = (r: Reporte, usuario: string) => new Blob([dibujar(r, usuario, imagenes())], { type: "application/pdf" });

/** El simbolo del menu, como imagen por su degradado */
function logo(): string | null {
  const lienzo = document.createElement("canvas");
  Object.assign(lienzo, { width: MARCO.ancho * 2, height: MARCO.alto * 2 });
  const c = lienzo.getContext("2d");
  if (!c) return null;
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
  return lienzo.toDataURL("image/png");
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
