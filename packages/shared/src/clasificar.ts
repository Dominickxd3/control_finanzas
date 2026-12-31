/* Pasa los gastos de "Otros gastos" a su categoria segun el motivo que la persona escribio. */
import { claveComercio, PISTAS, plano } from "./documentos.js";

type Cat = { Id: number; Nombre: string; Tipo: string };
type Gasto = { Id: number; Monto: number; Descripcion?: string | null; Motivo?: string | null; TarjetaId?: number | null; categoria?: { Nombre: string; Tipo: string } | null };

/* Palabras con que se cuenta un gasto -> nombre de la categoria (database/schema.sql) */
const PALABRAS: [RegExp, string][] = [
  [/MOVILIDAD|MOTO ?TAXI|\bMOTO\b|PASAJE|\bBUS\b|\bCOMBI\b|COLECTIVO|GASOLINA|\bTREN\b/, "TRANSPORTE"],
  [/DESAYUNO|ALMUERZO|\bCENA\b|COMIDA|\bMENU\b|LONCHE|MARCIANO|\bPAVO\b|POLLO|GASEOSA|REFRESCO|\bPAN\b|FRUTA|VERDURA|MERCADO|SNACK|GALLETA|HELADO|\bDULCES?\b/, "ALIMENTACION"],
  [/CANCHA|FUTBOL|\bCINE\b|FIESTA|CERVEZA|\bJUEGOS?\b|PARTIDO|CONCIERTO|PASEO/, "OCIO"],
  [/MEDICINA|PASTILLA|DOCTOR|MEDIC[OA]\b|DENTISTA/, "SALUD"],
  [/\bCURSOS?\b|MATRICULA|\bUTILES\b|\bLIBROS?\b|CUADERNO/, "EDUCACION"],
  [/TUBERIA|GASFIT|CERRAJER|PINTURA|\bCUARTO\b/, "VIVIENDA"],
  [/INTERNET|\bRECIBO\b|\bAGUA\b|RECARGA|TELEFONO/, "SERVICIOS"],
];
const OTROS = "OTROS GASTOS";
const sinClasificar = (t: Gasto) => t.categoria?.Tipo === "G" && plano(t.categoria.Nombre) === OTROS;

/** La que la persona ya le puso a ese mismo motivo o, si no, la que dicen sus palabras. */
export function categoriaDeMotivo<C extends Cat>(motivo: string, categorias: C[], historial: Gasto[] = []): C | undefined {
  const texto = plano(motivo).trim();
  if (texto.length < 3) return undefined;
  const buscar = (nombre?: string) => (nombre ? categorias.find((c) => c.Tipo === "G" && plano(c.Nombre) === nombre) : undefined);
  const usada = historial.find((t) => t.Motivo && t.categoria?.Tipo === "G" && !sinClasificar(t) && plano(t.Motivo).trim() === texto);
  return buscar(usada && plano(usada.categoria!.Nombre)) ?? buscar([...PALABRAS, ...PISTAS].find(([re]) => re.test(texto))?.[1]);
}

export type GrupoPorClasificar = {
  Motivo: string;
  /** null: el motivo no dice cual es */
  CategoriaId: number | null;
  /** No tienen motivo: se parecen a otros que si */
  Supuesto: boolean;
  Ids: number[];
  Total: number;
};

const MUESTRAS = 3;
const ACUERDO = 0.8;

/**
 * Lo que esta en "Otros gastos", junto por motivo. A los yapeos sin motivo les supone el de la misma persona,
 * si siempre fue uno, o el que casi siempre tienen los de ese monto exacto (1.50: el mototaxi).
 */
export function porClasificar(gastos: Gasto[], categorias: Cat[], billeteras: number[]): GrupoPorClasificar[] {
  const yapeo = (t: Gasto) => t.Monto > 0 && billeteras.includes(t.TarjetaId ?? 0);
  const persona = (t: Gasto) => claveComercio(t.Descripcion ?? "");
  const vistos = { persona: new Map<string, string[]>(), monto: new Map<string, string[]>() };
  const anotar = (m: Map<string, string[]>, k: string, v: string) => void (m.has(k) ? m.get(k)!.push(v) : m.set(k, [v]));
  for (const t of gastos) {
    if (!t.Motivo || t.categoria?.Tipo !== "G" || !yapeo(t)) continue;
    if (persona(t)) anotar(vistos.persona, persona(t), t.Motivo);
    anotar(vistos.monto, t.Monto.toFixed(2), t.Motivo);
  }
  const habitual = (motivos: string[] = [], minimo: number, acuerdo: number) => {
    const cuenta = new Map<string, number>();
    for (const m of motivos) cuenta.set(plano(m).trim(), (cuenta.get(plano(m).trim()) ?? 0) + 1);
    const [clave, n] = [...cuenta].sort((a, b) => b[1] - a[1])[0] ?? ["", 0];
    return n >= minimo && n / motivos.length >= acuerdo ? motivos.find((m) => plano(m).trim() === clave) : undefined;
  };

  const grupos = new Map<string, GrupoPorClasificar>();
  for (const t of gastos) {
    if (!sinClasificar(t)) continue;
    const supuesto = t.Motivo || !yapeo(t) ? undefined : habitual(vistos.persona.get(persona(t)), 1, 1) ?? habitual(vistos.monto.get(t.Monto.toFixed(2)), MUESTRAS, ACUERDO);
    const motivo = t.Motivo || supuesto;
    if (!motivo) continue;
    const clave = `${supuesto ? 1 : 0}${plano(motivo).trim()}`;
    let g = grupos.get(clave);
    if (!g) {
      const CategoriaId = categoriaDeMotivo(motivo, categorias, gastos)?.Id ?? null;
      if (supuesto && !CategoriaId) continue;
      grupos.set(clave, (g = { Motivo: motivo, CategoriaId, Supuesto: !!supuesto, Ids: [], Total: 0 }));
    }
    g.Ids.push(t.Id);
    g.Total = Math.round((g.Total + t.Monto) * 100) / 100;
  }
  // Primero lo que ya tiene categoria; lo supuesto, al final
  return [...grupos.values()].sort((a, b) => Number(a.Supuesto) - Number(b.Supuesto) || Number(!a.CategoriaId) - Number(!b.CategoriaId) || b.Ids.length - a.Ids.length);
}
