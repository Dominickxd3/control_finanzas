/**
 * Lo que llega a la vez para la misma clave se hace uno detras de otro: con dos ventanas o un doble toque, el segundo
 * ya ve lo que guardo el primero. En memoria: la app es un solo proceso. Claves distintas no se esperan.
 */
export class Turnos {
  private readonly cola = new Map<string, Promise<unknown>>();

  async hacer<T>(clave: string, trabajo: () => Promise<T>): Promise<T> {
    const mio = (this.cola.get(clave) ?? Promise.resolve()).then(trabajo, trabajo); // si el anterior fallo, este sigue igual
    this.cola.set(clave, mio);
    try {
      return await mio;
    } finally {
      if (this.cola.get(clave) === mio) this.cola.delete(clave);
    }
  }
}
