import type { Linea } from "@cf/shared";

/* Lee el texto de un PDF dentro del navegador: el archivo y su contrasena nunca salen del equipo. */

export class PdfConClave extends Error {}
const MAXIMO = 15 * 1024 * 1024;

export async function leerPdf(archivo: File, clave?: string): Promise<Linea[]> {
  if (archivo.size > MAXIMO) throw new Error("El archivo supera los 15 MB");
  const [pdfjs, trabajador] = await Promise.all([import("pdfjs-dist"), import("pdfjs-dist/build/pdf.worker.min.mjs?url")]);
  pdfjs.GlobalWorkerOptions.workerSrc = trabajador.default;
  const tarea = pdfjs.getDocument({ data: new Uint8Array(await archivo.arrayBuffer()), password: clave });
  try {
    const doc = await tarea.promise;
    const lineas: Linea[] = [];
    for (let n = 1; n <= doc.numPages; n++) {
      const { items } = await (await doc.getPage(n)).getTextContent();
      const trozos = items.flatMap((i) =>
        "str" in i && i.str.trim() ? [{ texto: i.str.trim(), x: i.transform[4] as number, fin: (i.transform[4] as number) + i.width, y: i.transform[5] as number }] : [],
      );
      trozos.sort((a, b) => b.y - a.y);
      // Una linea son los trozos a casi la misma altura, de izquierda a derecha
      let fila: typeof trozos = [];
      const cerrar = () => {
        if (!fila.length) return;
        fila.sort((a, b) => a.x - b.x);
        lineas.push({ texto: fila.map((t) => t.texto).join(" "), trozos: fila.map(({ texto, x, fin }) => ({ texto, x, fin })) });
      };
      for (const t of trozos) {
        if (fila.length && Math.abs(fila[0].y - t.y) > 3) {
          cerrar();
          fila = [];
        }
        fila.push(t);
      }
      cerrar();
    }
    if (!lineas.length) throw new Error("Este PDF es una imagen y no se puede leer. Descargue el original desde su banco o empresa.");
    return lineas;
  } catch (e) {
    const nombre = (e as Error)?.name;
    if (nombre === "PasswordException") throw new PdfConClave(clave ? "Esa contraseña no abre el archivo" : "El archivo pide contraseña");
    if (nombre === "InvalidPDFException") throw new Error("El archivo no es un PDF válido");
    throw e;
  } finally {
    void tarea.destroy();
  }
}
