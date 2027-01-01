/* Numero al azar que identifica a este navegador: asi, al volver a ingresar, no cuenta como otro dispositivo. */
const CLAVE = "cf_equipo";

export function esteEquipo(): string | undefined {
  try {
    const previo = localStorage.getItem(CLAVE);
    if (previo) return previo;
    const nuevo = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
    localStorage.setItem(CLAVE, nuevo);
    return nuevo;
  } catch {
    return undefined; // navegador sin almacenamiento
  }
}
