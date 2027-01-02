import type { Linea } from "@cf/shared";
import { lineasDePaginaPdf } from "./pdf-geometria";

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
    const paginasSinTexto: number[] = [];
    for (let n = 1; n <= doc.numPages; n++) {
      const pagina = await doc.getPage(n);
      const vista = pagina.getViewport({ scale: 1 });
      const { items } = await pagina.getTextContent();
      const filas = lineasDePaginaPdf(items, vista, n, pdfjs.Util.transform);
      if (!filas.length) paginasSinTexto.push(n);
      lineas.push(...filas);
      pagina.cleanup();
    }
    if (paginasSinTexto.length && lineas.length) lineas[0].paginasSinTexto = paginasSinTexto;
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
