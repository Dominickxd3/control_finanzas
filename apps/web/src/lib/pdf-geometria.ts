import type { Linea, TrozoPdf } from "@cf/shared";

/** Agrupa por línea base, con tolerancia proporcional a la altura de la fuente. */
export function agruparPdf(trozos: (TrozoPdf & { y: number; alto: number })[], pagina: number, anchoPagina: number, altoPagina: number, rotacion: number): Linea[] {
  const ordenados = [...trozos].sort((a, b) => a.y - b.y || a.x - b.x);
  const alturas = ordenados.map(t => t.alto).filter(h => h > 0).sort((a,b) => a-b);
  const tolerancia = Math.max(1, Math.min(4, (alturas[Math.floor(alturas.length / 2)] ?? 10) * 0.3));
  const filas: Linea[] = [];
  let fila: typeof trozos = [];
  const cerrar = () => {
    if (!fila.length) return;
    fila.sort((a,b) => a.x - b.x);
    filas.push({ texto: fila.map(t => t.texto).join(" "), trozos: fila, pagina, anchoPagina, altoPagina, rotacion, y: Math.min(...fila.map(t=>t.y)) });
    fila = [];
  };
  for (const t of ordenados) {
    if (fila.length && Math.abs(fila[0].y - t.y) > tolerancia) cerrar();
    fila.push(t);
  }
  cerrar();
  return filas;
}

type ElementoPdf = {str:string; transform:number[]; height:number; width:number} | {type:string};
type VistaPdf = {transform:number[]; scale:number; width:number; height:number; rotation:number};

/** La geometría se calcula en la vista (incluye rotación y escala) y mantiene la matriz original. */
export function lineasDePaginaPdf(items: ElementoPdf[], vista: VistaPdf, n: number, transformar: (a:number[],b:number[])=>number[]): Linea[] {
  const trozos = items.flatMap((i) => {
    if (!("str" in i) || !i.str.trim()) return [];
    const t = transformar(vista.transform, i.transform);
    const alto = Math.hypot(t[2], t[3]) || i.height;
    const ancho = i.width * vista.scale;
    const angulo = Math.atan2(t[1], t[0]);
    const dx = Math.cos(angulo) * ancho, dy = Math.sin(angulo) * ancho;
    return [{ texto: i.str.trim(), x: Math.min(t[4], t[4] + dx), fin: Math.max(t[4], t[4] + dx),
      y: t[5], yFin: t[5] + dy, alto, ancho, angulo, transformacion: [...i.transform] }];
  });
  return agruparPdf(trozos,n,vista.width,vista.height,vista.rotation);
}
