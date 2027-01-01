import { HttpException } from '@nestjs/common';

/** Cuenta usos por clave dentro de una ventana de tiempo. En memoria: la app es un solo proceso. */
export class Limite {
  private readonly usos = new Map<string, { n: number; fin: number }>();
  private limpieza = 0;

  constructor(private readonly max: number, private readonly ventana: number) {}

  /** Anota un uso. Devuelve 0 si se permite o, si ya paso el limite, los segundos que faltan. */
  gastar(clave: string, ahora = Date.now()): number {
    if (ahora >= this.limpieza) {
      for (const [k, u] of this.usos) if (u.fin <= ahora) this.usos.delete(k);
      this.limpieza = ahora + this.ventana;
    }
    const previo = this.usos.get(clave);
    const uso = previo && previo.fin > ahora ? previo : { n: 0, fin: ahora + this.ventana };
    this.usos.set(clave, uso);
    return ++uso.n > this.max ? Math.ceil((uso.fin - ahora) / 1000) : 0;
  }

  olvidar(clave: string): void {
    this.usos.delete(clave);
  }
}

const enPalabras = (s: number) => (s < 60 ? `${s} segundos` : s === 60 ? '1 minuto' : `${Math.ceil(s / 60)} minutos`);

export const demasiados = (que: string, segundos: number) => new HttpException(`${que}. Espere ${enPalabras(segundos)} e intente otra vez.`, 429);

/** IIS agrega el puerto de la conexion ("190.1.2.3:51234"), y cambia en cada una: sin quitarlo el limite no serviria. */
export const sinPuerto = (ip: string) => /^\[(.+)\](?::\d+)?$/.exec(ip)?.[1] ?? /^(\d+\.\d+\.\d+\.\d+):\d+$/.exec(ip)?.[1] ?? ip;
