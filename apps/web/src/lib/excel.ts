import { lineasDeTabla, type Linea } from "@cf/shared";

/* Lee un Excel (.xlsx) o CSV dentro del navegador: el archivo nunca sale del equipo. */

const MAXIMO = 15 * 1024 * 1024;

export async function leerHoja(archivo: File): Promise<Linea[]> {
  if (archivo.size > MAXIMO) throw new Error("El archivo supera los 15 MB");
  if (/\.xls$/i.test(archivo.name)) throw new Error("Ese Excel es de un formato antiguo (.xls). Ábralo y guárdelo como .xlsx.");
  let lineas: Linea[];
  if (/\.csv$/i.test(archivo.name)) lineas = lineasDeTabla(filasCsv(await archivo.text()));
  else {
    const { default: leer } = await import("read-excel-file/browser");
    const hojas = await leer(archivo).catch(() => {
      throw new Error("No se pudo abrir el Excel. Si tiene contraseña, guárdelo sin ella e inténtelo otra vez.");
    });
    lineas = hojas.flatMap((h) => lineasDeTabla(h.data as Parameters<typeof lineasDeTabla>[0]));
  }
  if (!lineas.length) throw new Error("El archivo no tiene datos");
  return lineas;
}

function filasCsv(texto: string): string[][] {
  const separador = (texto.split("\n").find((l) => /fecha/i.test(l)) ?? texto).includes(";") ? ";" : ",";
  return texto.replace(/^\uFEFF/, "").split(/\r?\n/).map((l) => {
    const celdas = [""];
    let entre = false;
    for (const c of l) {
      if (c === '"') entre = !entre;
      else if (c === separador && !entre) celdas.push("");
      else celdas[celdas.length - 1] += c;
    }
    return celdas;
  });
}
