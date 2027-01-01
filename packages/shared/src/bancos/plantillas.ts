/**
 * Motor determinista de plantillas bancarias.
 * Inspirado en el diseño de templates/detectors de longieirl/bankstatementprocessor (Apache-2.0).
 * Sin ejecutar código suministrado por los usuarios, sin OCR ni servicios externos.
 * Conserva leerEstado() como parser de movimientos; este módulo identifica el formato
 * y extrae el resumen que el parser general no modela.
 */
import { z } from "zod";
import { plano, type Linea } from "../documentos.js";

const esquemaCampo = z.object({
  etiquetas: z.array(z.string().min(3).max(100)).min(1).max(10),
  tipo: z.enum(["dinero", "fecha"]),
  /** N-ésimo valor junto a la etiqueta; "ultimo" para el cierre del ciclo. */
  indice: z.union([z.number().int().min(0).max(10), z.literal("ultimo")]).default(0),
});
export const esquemaPlantilla = z.object({
  id: z.string().regex(/^[a-z0-9_-]{3,80}$/),
  banco: z.string().min(2).max(60),
  producto: z.enum(["credito", "ahorros", "corriente", "billetera"]),
  version: z.number().int().positive(),
  activa: z.boolean().default(true),
  deteccion: z.object({
    /** Cada grupo exige al menos una de sus variantes. */
    grupos: z.array(z.array(z.string().min(5).max(100)).min(1).max(8)).min(2).max(12),
    excluir: z.array(z.string().min(4).max(100)).max(10).default([]),
  }),
  campos: z.record(z.string(), esquemaCampo),
});
export type PlantillaBanco = z.infer<typeof esquemaPlantilla>;
export type CampoExtraido = { valor: number | string; etiqueta: string; linea: number };
export type LecturaPlantilla = {
  plantilla: PlantillaBanco | null;
  puntuacion: number;
  alternativas: { id: string; puntuacion: number }[];
  campos: Record<string, CampoExtraido>;
  observaciones: string[];
  requiereRevision: boolean;
};

const plantillaBcpVisa = {
  id: "bcp-visa-2026-v1",
  banco: "BCP",
  producto: "credito",
  version: 1,
  activa: true,
  deteccion: {
    grupos: [
      ["ESTADO DE CUENTA TARJETA VISA", "ESTADO DE CUENTA DE TARJETA DE CREDITO"],
      ["CICLO DE FACTURACION"],
      ["NUMERO DE TARJETA"],
      ["LINEA DE CREDITO"],
      ["PAGO MINIMO", "PAGO TOTAL"],
      ["MONTO TOTAL FACTURADO", "PAGO BANCA MOVIL"],
    ],
    excluir: ["ESTADO DE CUENTA DE AHORROS"],
  },
  campos: {
    lineaCredito: { etiquetas: ["LINEA DE CREDITO S/"], tipo: "dinero", indice: 0 },
    lineaUtilizada: { etiquetas: ["LINEA UTILIZADA S/"], tipo: "dinero", indice: 1 },
    creditoDisponible: { etiquetas: ["CREDITO DISPONIBLE S/"], tipo: "dinero", indice: 2 },
    pagoMinimo: { etiquetas: ["PAGO MINIMO S/"], tipo: "dinero", indice: 0 },
    pagoTotal: { etiquetas: ["PAGO TOTAL S/"], tipo: "dinero", indice: 1 },
    fechaVencimiento: { etiquetas: ["FECHA LIMITE DE PAGO"], tipo: "fecha", indice: 0 },
    fechaCierre: { etiquetas: ["DIA DE CIERRE"], tipo: "fecha", indice: "ultimo" },
  },
} satisfies PlantillaBanco;

/** Registro en memoria: el backend podrá agregar versiones validadas desde SQL Server. */
export const PLANTILLAS_BANCARIAS: readonly PlantillaBanco[] = [
  esquemaPlantilla.parse(plantillaBcpVisa),
];

const texto = (lineas: Linea[]) => lineas.map((l) => plano(l.texto));
const contiene = (lineas: string[], patron: string) => lineas.some((l) => l.includes(plano(patron)));

export function puntuarPlantilla(lineas: Linea[], plantilla: PlantillaBanco): number {
  if (!plantilla.activa || lineas.length === 0) return 0;
  const primeras = texto(lineas.slice(0, 130));
  if (plantilla.deteccion.excluir.some((x) => contiene(primeras, x))) return 0;
  const acertadas = plantilla.deteccion.grupos.filter((grupo) => grupo.some((s) => contiene(primeras, s))).length;
  // No aceptar identificaciones por una única palabra común como VISA o BCP.
  if (acertadas < 3) return 0;
  return Math.round((acertadas / plantilla.deteccion.grupos.length) * 100);
}

const CANTIDAD = /(?<![\\dA-Z/])(?:\\d{1,3}(?:[.,]\\d{3})+|\\d+)(?:[.,]\\d{2})?(?![\\d/])/g;
const FECHA = /(?<!\\d)(\\d{1,2})[\\/.-](\\d{1,2})[\\/.-](\\d{2}|20\\d{2})(?!\\d)/g;
const soloNumeros = (s: string): string[] => [...s.matchAll(CANTIDAD)].map((m) => m[0]);
const fechas = (s: string): string[] => [...s.matchAll(FECHA)].map((m) => m[0]);

function dinero(s: string): number | null {
  let valor = s.replace(/\\s/g, "");
  if (/^\\d{1,3}(?:\\.\\d{3})+,\\d{2}$/.test(valor)) valor = valor.replace(/\\./g, "").replace(",", ".");
  else valor = valor.replace(/,/g, "");
  const n = Number(valor);
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : null;
}

function fechaIso(s: string): string | null {
  const m = /^(\\d{1,2})[\\/.-](\\d{1,2})[\\/.-](\\d{2}|20\\d{2})$/.exec(s);
  if (!m) return null;
  const dia = Number(m[1]), mes = Number(m[2]);
  const anio = Number(m[3].length === 2 ? "20" + m[3] : m[3]);
  const d = new Date(Date.UTC(anio, mes - 1, dia));
  return d.getUTCFullYear() === anio && d.getUTCMonth() === mes - 1 && d.getUTCDate() === dia
    ? `${anio}-${String(mes).padStart(2, "0")}-${String(dia).padStart(2, "0")}` : null;
}

/**
 * Extrae valores de la misma línea, o de las dos siguientes si el banco usa
 * encabezados en una fila e importes en otra. El índice refiere a la posición
 * del valor dentro de la fila de cifras (ej. 3 columnas: total, usado, disponible).
 * No se confía en el nombre del archivo ni se inventan valores ausentes.
 */
export function extraerCamposPlantilla(lineas: Linea[], plantilla: PlantillaBanco): Record<string, CampoExtraido> {
  const normalizadas = texto(lineas);
  const resultado: Record<string, CampoExtraido> = {};
  for (const [nombre, regla] of Object.entries(plantilla.campos)) {
    const etiquetas = regla.etiquetas.map(plano);
    for (let i = 0; i < normalizadas.length; i++) {
      const etiqueta = etiquetas.find((e) => normalizadas[i].includes(e));
      if (!etiqueta) continue;
      const posibles = regla.tipo === "dinero" ? soloNumeros : fechas;
      // Primero buscar después de la etiqueta; preferirla si contiene una cifra.
      const local = normalizadas[i].slice(normalizadas[i].indexOf(etiqueta) + etiqueta.length);
      let valores = posibles(local);
      let origen = i;
      if (valores.length === 0 || (typeof regla.indice === "number" && valores.length <= regla.indice)) {
        for (let siguiente = i + 1; siguiente <= Math.min(i + 2, normalizadas.length - 1); siguiente++) {
          const hallados = posibles(normalizadas[siguiente]);
          if (hallados.length && (regla.indice === "ultimo" || hallados.length > regla.indice)) {
            valores = hallados;
            origen = siguiente;
            break;
          }
        }
      }
      const indice = regla.indice === "ultimo" ? valores.length - 1 : regla.indice;
      const crudo = valores[indice];
      if (!crudo) continue;
      const convertido = regla.tipo === "dinero" ? dinero(crudo) : fechaIso(crudo);
      if (convertido === null) continue;
      resultado[nombre] = { valor: convertido, etiqueta, linea: origen };
      break;
    }
  }
  return resultado;
}

const aCentimos = (n: number) => Math.round(n * 100);
export function validarResumenBancario(campos: Record<string, CampoExtraido>): string[] {
  const valor = (k: string) => typeof campos[k]?.valor === "number" ? campos[k].valor as number : null;
  const [limite, usada, disponible, minimo, total] =
    ["lineaCredito", "lineaUtilizada", "creditoDisponible", "pagoMinimo", "pagoTotal"].map(valor);
  const observaciones: string[] = [];
  if (limite !== null && usada !== null && disponible !== null &&
      aCentimos(limite) !== aCentimos(usada) + aCentimos(disponible)) {
    observaciones.push("La línea total no coincide con utilizada más disponible.");
  }
  if (minimo !== null && total !== null && minimo > total) {
    observaciones.push("El pago mínimo supera el pago total.");
  }
  if (!campos.pagoTotal) observaciones.push("No se pudo identificar con certeza el pago total.");
  return observaciones;
}

export function reconocerEstadoBancario(
  lineas: Linea[],
  plantillas: readonly PlantillaBanco[] = PLANTILLAS_BANCARIAS,
): LecturaPlantilla {
  const candidatas = plantillas.map((plantilla) => ({ plantilla, puntuacion: puntuarPlantilla(lineas, plantilla) }))
    .sort((a, b) => b.puntuacion - a.puntuacion || a.plantilla.id.localeCompare(b.plantilla.id));
  const alternativas = candidatas.map(({ plantilla, puntuacion }) => ({ id: plantilla.id, puntuacion }));
  const primera = candidatas[0];
  const empate = !!primera && primera.puntuacion > 0 && candidatas[1]?.puntuacion === primera.puntuacion;
  const plantilla = primera && primera.puntuacion >= 80 && !empate ? primera.plantilla : null;
  const campos = plantilla ? extraerCamposPlantilla(lineas, plantilla) : {};
  const observaciones = plantilla ? validarResumenBancario(campos) : ["Formato bancario sin plantilla validada."];
  if (empate) observaciones.push("Varias plantillas coinciden; seleccione el formato manualmente.");
  return {
    plantilla,
    puntuacion: primera?.puntuacion ?? 0,
    alternativas,
    campos,
    observaciones,
    requiereRevision: !plantilla || observaciones.length > 0,
  };
}
