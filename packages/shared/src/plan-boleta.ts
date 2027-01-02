import { sueldoNeto } from "./neto.js";

type Boleta = { Ingresos: number; Descuentos: { Nombre: string; Monto: number; Adelanto?: true }[] };
const MAXIMO = 10;
const redondear = (n: number) => Math.round(n * 100) / 100;

/** Plan que sale de sus boletas de sueldo: el promedio de lo que gano, de lo que le descontaron y de lo que recibio, porque no todos los meses son iguales.
    Los adelantos no son descuento. Lo que no se repite (tardanzas, faltas…) va junto, y asi el neto es el promedio exacto. */
export function planDeBoletas(boletas: Boleta[]): { Sueldo: number; Descuentos: { Nombre: string; Monto: number }[] } | null {
  const n = boletas.length;
  if (!n) return null;
  const promedio = (de: (b: Boleta) => number) => redondear(boletas.reduce((s, b) => s + de(b), 0) / n);
  const Sueldo = promedio((b) => b.Ingresos);
  const neto = promedio((b) => sueldoNeto(b.Ingresos, b.Descuentos));
  if (neto <= 0) return null;
  const nombres = new Map<string, { Nombre: string; veces: number; suma: number }>();
  for (const b of boletas) {
    const suyos = new Set<string>();
    for (const d of b.Descuentos) {
      if (d.Adelanto) continue;
      const clave = d.Nombre.trim().toLowerCase();
      const x = nombres.get(clave) ?? { Nombre: d.Nombre, veces: 0, suma: 0 };
      nombres.set(clave, { ...x, veces: x.veces + (suyos.has(clave) ? 0 : 1), suma: x.suma + d.Monto });
      suyos.add(clave);
    }
  }
  const Descuentos = [...nombres.values()].filter((x) => x.veces * 2 > n).sort((a, b) => b.suma - a.suma).slice(0, MAXIMO - 1).map((x) => ({ Nombre: x.Nombre, Monto: redondear(x.suma / n) }));
  const falta = redondear(Sueldo - neto - Descuentos.reduce((s, d) => s + d.Monto, 0));
  if (falta >= 1 || (falta > 0 && !Descuentos.length)) Descuentos.push({ Nombre: "Otros descuentos", Monto: falta });
  else if (falta && Descuentos.length) Descuentos[0].Monto = redondear(Descuentos[0].Monto + falta); // centavos del redondeo
  return { Sueldo, Descuentos };
}
