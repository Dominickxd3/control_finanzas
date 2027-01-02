/* Avisa al servidor como salio la lectura de un archivo, para que el administrador sepa que formatos faltan.
   Solo codigos: ni montos, ni nombres, ni nada de lo que dice el archivo. */
import type { ImportacionInput } from "@cf/shared";
import { apiRequest } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { soporte } from "@/lib/soporte-activo";

export const esHoja = (nombre: string) => /\.(?:xlsx?|csv)$/i.test(nombre);

export function anotarImportacion(nombre: string, d: Omit<ImportacionInput, "Formato">): void {
  const { token } = useAuth.getState();
  if (!token || soporte) return;
  void apiRequest("/importaciones", { method: "POST", token, body: { ...d, Formato: esHoja(nombre) ? "EXCEL" : "PDF" } }).catch(() => undefined);
}
