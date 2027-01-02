/**
 * Motor determinista de plantillas bancarias.
 * Inspirado en el diseño de templates/detectors de longieirl/bankstatementprocessor (Apache-2.0).
 * Sin ejecutar código suministrado por los usuarios, sin OCR ni servicios externos.
 * El lector general queda como respaldo de revisión; la plantilla dirige la tabla y el resumen.
 */
import { z } from "zod";
import { plano, leerEstado, type Estado, type Linea } from "../documentos.js";
import { importeCentimos } from "./importe.js";
import { extraerTablaCredito, type TablaLeida } from "./tabla.js";

const esquemaCampo = z.object({
  etiquetas: z.array(z.string().min(3).max(100)).min(1).max(10),
  tipo: z.enum(["dinero", "fecha"]),
  /** N-ésimo valor junto a la etiqueta; "ultimo" para el cierre del ciclo. */
  indice: z.union([z.number().int().min(0).max(10), z.literal("ultimo")]).default(0),
});
const etiquetas = z.array(z.string().min(2).max(100)).min(1).max(20);
const esquemaMovimientos = z.object({
  columnas: z.object({ PEN: etiquetas, USD: etiquetas }),
  fechas: z.union([z.literal(1), z.literal(2)]),
  saldoAnterior: etiquetas,
  total: etiquetas,
  pagos: etiquetas,
  cargosSinFecha: z.array(z.string().min(3).max(100)).max(20),
  cuotasResumen: z.array(z.string().min(3).max(100)).max(20),
  detalleCuotas: z.enum(["bcp-v1"]).optional(),
  ignorar: z.array(z.string().min(3).max(100)).max(20),
  subtotales: z.array(z.string().min(3).max(100)).max(10),
  secciones: z.array(z.object({ tipo: z.enum(["pago","compra","cargo"]), etiquetas })).max(3),
}).refine(m=>new Set(m.secciones.map(s=>s.tipo)).size===m.secciones.length, "Secciones duplicadas");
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
  requeridos: z.array(z.string()).max(20).default([]),
  // Una plantilla con pruebas sintéticas no se promueve automáticamente a producción.
  muestras: z.enum(["sinteticas","verificadas"]).default("sinteticas"),
  movimientos: esquemaMovimientos.optional(),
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
  tabla: TablaLeida | null;
  resumenValido: boolean;
};

const plantillaBcpVisa = {
  id: "bcp-visa-2026-v2",
  banco: "BCP",
  producto: "credito",
  version: 2,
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
    fechaInicio: { etiquetas: ["DIA DE CIERRE"], tipo: "fecha", indice: 0 },
  },
  requeridos: ["pagoTotal","pagoMinimo","fechaInicio","fechaCierre","fechaVencimiento","lineaCredito","lineaUtilizada","creditoDisponible"],
  muestras: "sinteticas",
  movimientos: {
    columnas: { PEN:["SOLES","S/","PEN"], USD:["DOLARES","US$","USD"] },
    fechas: 2,
    saldoAnterior:["SALDO ANTERIOR","DEUDA ANTERIOR"],
    total:["MONTO TOTAL FACTURADO"],
    pagos:["PAGO BANCA MOVIL","PAGO DE TARJETA","PAGO RECIBIDO","PAGO EFECTUADO","PAGO AUTOMATICO","SU PAGO"],
    cargosSinFecha:["INTERESES","GASTO MENSUAL POR SEGURO","SEGURO DE DESGRAVAMEN","COMISION"],
    cuotasResumen:["CUOTA DEL MES"], detalleCuotas:"bcp-v1",
    ignorar:["FECHA DE COBRO DE MEMBRESIA"],
    subtotales:[], secciones:[],
  },
} satisfies PlantillaBanco;

// Variante de crédito con secciones. Basada en formatos documentados, pruebas sintéticas únicamente.
const plantillaInterbank = {
  id:"interbank-credito-secciones-v1", banco:"Interbank", producto:"credito", version:1, activa:true,
  deteccion:{ grupos:[["INTERBANK"],["AL CIERRE DE"],["PAGOS REALIZADOS"],["TUS CONSUMOS"],["OTROS COBROS"]], excluir:["ESTADO DE CUENTA DE AHORROS"] },
  campos:{
    fechaInicio:{etiquetas:["PERIODO DEL","DEL"],tipo:"fecha",indice:0},
    fechaCierre:{etiquetas:["AL CIERRE DE"],tipo:"fecha",indice:0},
    fechaVencimiento:{etiquetas:["FECHA LIMITE DE PAGO","FECHA DE VENCIMIENTO"],tipo:"fecha",indice:0},
    pagoTotal:{etiquetas:["PAGO TOTAL S/"],tipo:"dinero",indice:0},
    pagoMinimo:{etiquetas:["PAGO MINIMO S/"],tipo:"dinero",indice:0},
  },
  requeridos:["fechaInicio","fechaCierre","fechaVencimiento","pagoTotal","pagoMinimo"],
  muestras:"sinteticas",
  movimientos:{
    columnas:{PEN:["S/","SOLES","PEN"],USD:["US$","DOLARES","USD"]},
    fechas:1, saldoAnterior:["SALDO ANTERIOR","DEUDA ANTERIOR"],total:["MONTO TOTAL FACTURADO","TOTAL FACTURADO"],
    pagos:["PAGO REALIZADO","PAGO DE TARJETA"],cargosSinFecha:[],cuotasResumen:["CUOTA DEL MES"],ignorar:[],
    subtotales:["SUBTOTAL"],secciones:[{tipo:"pago",etiquetas:["PAGOS REALIZADOS"]},{tipo:"compra",etiquetas:["TUS CONSUMOS"]},{tipo:"cargo",etiquetas:["OTROS COBROS"]}],
  },
} satisfies PlantillaBanco;

/** Registro en memoria: el backend podrá agregar versiones validadas desde SQL Server. */
export const PLANTILLAS_BANCARIAS: readonly PlantillaBanco[] = [
  esquemaPlantilla.parse(plantillaBcpVisa),
  esquemaPlantilla.parse(plantillaInterbank),
];

const texto = (lineas: Linea[]) => lineas.map((l) => plano(l.texto));
const contiene = (lineas: string[], patron: string) => lineas.some((l) => l.includes(plano(patron)));

export function puntuarPlantilla(lineas: Linea[], plantilla: PlantillaBanco): number {
  if (!plantilla.activa || lineas.length === 0) return 0;
  const primeras = texto(lineas.slice(0, 130));
  if (!plantilla.deteccion.grupos[0].some(s=>contiene(primeras,s))) return 0;
  if (plantilla.deteccion.excluir.some((x) => contiene(texto(lineas), x))) return 0;
  const acertadas = plantilla.deteccion.grupos.filter((grupo) => grupo.some((s) => contiene(primeras, s))).length;
  // No aceptar identificaciones por una única palabra común como VISA o BCP.
  if (acertadas < 3) return 0;
  return Math.round((acertadas / plantilla.deteccion.grupos.length) * 100);
}

const CANTIDAD = /(?<![\dA-Z/.,])(?:-?\s*(?:\d{1,3}(?:,\d{3})+|\d*)\.\d{2}|-?\s*(?:\d{1,3}(?:\.\d{3})+|\d+),\d{2}|-?(?:\d{1,3}(?:,\d{3})+|\d+))(?:-| CR)?(?![\d/.,%])/g;
const FECHA = /(?<!\d)(\d{1,2})[\/.-](\d{1,2})[\/.-](20\d{2}|\d{2})(?!\d)/g;
const soloNumeros = (s: string): string[] => [...s.replace(FECHA," ").matchAll(CANTIDAD)].map((m) => m[0].trim());
const fechas = (s: string): string[] => [...s.matchAll(FECHA)].map((m) => m[0]);

function dinero(s: string): number | null {
  const n=importeCentimos(s,true);
  return n===null ? null : n/100;
}

function fechaIso(s: string): string | null {
  const m = /^(\d{1,2})[\/.-](\d{1,2})[\/.-](20\d{2}|\d{2})$/.exec(s);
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
      const indiceLocal = regla.tipo === "dinero" ? 0 : regla.indice;
      if (valores.length === 0 || (typeof indiceLocal === "number" && valores.length <= indiceLocal)) {
        for (let siguiente = i + 1; siguiente <= Math.min(i + 2, normalizadas.length - 1); siguiente++) {
          if (lineas[i].pagina !== lineas[siguiente].pagina) break;
          const candidata = normalizadas[siguiente];
          if (regla.tipo === "dinero" && /[A-Z]/.test(candidata.replace(/PEN|USD|US\$|S\/|CR/g,""))) break;
          if (regla.tipo === "fecha" && /PAGO|VENCIMIENTO|FACTURACION/.test(candidata)) break;
          const hallados = posibles(candidata);
          if (hallados.length && (regla.indice === "ultimo" || hallados.length > regla.indice)) {
            valores = hallados;
            origen = siguiente;
            break;
          }
        }
      }
      const seleccion = origen === i ? indiceLocal : regla.indice;
      const indice = seleccion === "ultimo" ? valores.length - 1 : seleccion;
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
  if ((minimo !== null && minimo < 0) || (total !== null && total < 0)) observaciones.push("Pago mínimo o total negativo: revise el saldo a favor.");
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
  if (plantilla) {
    for (const requerido of plantilla.requeridos) if (!campos[requerido]) observaciones.push("Falta el campo obligatorio: "+requerido+".");
    const inicio=campos.fechaInicio?.valor, cierre=campos.fechaCierre?.valor, vence=campos.fechaVencimiento?.valor;
    if (typeof inicio==="string" && typeof cierre==="string" && (inicio>=cierre || Date.parse(cierre)-Date.parse(inicio)>62*86400000)) observaciones.push("Ciclo de facturación inválido.");
    if (typeof vence==="string" && typeof cierre==="string" && vence<cierre) observaciones.push("El vencimiento es anterior al cierre.");
  }
  const resumenValido=!!plantilla && observaciones.length===0;
  const tabla=plantilla ? extraerTablaCredito(lineas,plantilla,campos):null;
  if (tabla) observaciones.push(...tabla.observaciones);
  if (plantilla && plantilla.muestras!=="verificadas") observaciones.push("Plantilla experimental: requiere revisión con documentos reales.");
  if (empate) observaciones.push("Varias plantillas coinciden; seleccione el formato manualmente.");
  return {
    plantilla,
    puntuacion: primera?.puntuacion ?? 0,
    alternativas,
    campos,
    observaciones,
    requiereRevision: !plantilla || observaciones.length > 0,
    tabla, resumenValido,
  };
}

/** Una sola decisión de extracción. Nunca usar un cuadre genérico para autorizar un PDF no validado. */
export function leerEstadoBancario(lineas: Linea[], hoy: Date, cuenta: boolean, plantillas=PLANTILLAS_BANCARIAS): { estado: Estado; reconocimiento: LecturaPlantilla; posicional: boolean } {
  const reconocimiento=reconocerEstadoBancario(lineas,plantillas);
  const tabla=reconocimiento.tabla, campos=reconocimiento.campos;
  const generico=leerEstado(lineas,hoy,cuenta);
  if (cuenta || !tabla?.estructuraCompleta || typeof campos.fechaCierre?.valor!=="string") return {estado:generico,reconocimiento,posicional:false};
  const hasta=campos.fechaCierre.valor;
  const pen=tabla.cuadre.find(c=>c.moneda==="PEN");
  const total=pen ? {banco:pen.declarado/100,leido:pen.calculado/100,coincide:tabla.completa && reconocimiento.resumenValido}:null;
  const utilizada=campos.lineaUtilizada?.valor;
  const linea=typeof utilizada==="number" && total?.coincide ? {hasta,utilizada,total:total.banco,pagos:tabla.movimientos.filter(c=>c.naturaleza==="pago"&&c.Moneda==="PEN").map(c=>c.Monto)}:null;
  return {estado:{consumos:tabla.movimientos,ultimos4:generico.ultimos4,anioSupuesto:false,total,periodos:[{hasta,total,linea}]},reconocimiento,posicional:true};
}

/** Excel conserva su flujo; un PDF requiere coincidencia de formato, producto y validaciones completas. */
export function puedeImportarPdfAutomatico(r: LecturaPlantilla, posicional: boolean, cuenta: boolean): boolean {
  return !cuenta && posicional && !r.requiereRevision && r.puntuacion===100 && !!r.tabla?.completa && r.resumenValido;
}
