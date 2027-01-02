import { fechaDeCuota, fechaInicial, leerCuota, plano, type Consumo, type Linea } from "../documentos.js";
import { importeCentimos } from "./importe.js";
import type { CampoExtraido, PlantillaBanco } from "./plantillas.js";

type Moneda = "PEN" | "USD";
const MONEDAS = ["PEN", "USD"] as const;
type Par = Record<Moneda, number>;
const cero = (): Par => ({ PEN: 0, USD: 0 });
type Seccion = "pago" | "compra" | "cargo" | "general";
type Anclas = Record<Moneda, number>;
export type CuadreMoneda = { moneda: Moneda; anterior: number; movimientos: number; calculado: number; declarado: number; coincide: boolean };
export type TablaLeida = { movimientos: Consumo[]; cuadre: CuadreMoneda[]; observaciones: string[]; filas: number; completa: boolean; estructuraCompleta: boolean };

const empieza = (texto: string, etiquetas: readonly string[]) => etiquetas.some(e => texto === plano(e) || texto.startsWith(plano(e) + " ") || texto.startsWith(plano(e) + ":"));
const coincide = (a: Par,b: Par) => MONEDAS.every(m => a[m] === b[m]);
const fechaLocal = (iso: string) => new Date(iso + "T23:59:59");

/** Anclas reales de la cabecera, normalizadas al ancho de la página. No estimar por cantidad de espacios. */
function anclasDe(l: Linea, reglas: NonNullable<PlantillaBanco["movimientos"]>): Anclas | null {
  const ancho = l.anchoPagina ?? 1;
  const anclas = MONEDAS.map(moneda => l.trozos.filter(t => reglas.columnas[moneda].some(e=>plano(t.texto) === plano(e))));
  if (anclas.some(xs=>xs.length !== 1)) return null;
  const [pen,usd] = anclas.map(xs=>xs[0].fin/ancho);
  return Number.isFinite(pen) && Number.isFinite(usd) && usd > pen ? { PEN:pen, USD:usd } : null;
}
function celdas(l: Linea, anclas: Anclas): { importes: Par; presentes: Set<Moneda>; texto: string; error: boolean } {
  const importes = cero(), presentes = new Set<Moneda>();
  const ancho = l.anchoPagina ?? 1, distancia = anclas.USD-anclas.PEN;
  const resto: string[] = [];
  let error = false;
  const trozos = [...l.trozos].sort((a,b)=>a.x-b.x);
  // PDF.js puede dividir el signo o CR en otro fragmento; unir únicamente vecinos del importe.
  const unidos: typeof trozos = [];
  for (const t of trozos) {
    const anterior = unidos.at(-1);
    if (anterior && t.x-anterior.fin <= distancia*ancho*0.12 &&
      (/^(?:-|CR)$/i.test(t.texto.trim()) && importeCentimos(anterior.texto) !== null ||
        /^(?:-|\+|S\/\.?|US\$)$/i.test(anterior.texto.trim()) && importeCentimos(t.texto) !== null)) {
      unidos[unidos.length-1] = {...anterior, texto: anterior.texto+" "+t.texto, fin:t.fin};
    } else unidos.push(t);
  }
  for (const t of unidos) {
    const fin = t.fin/ancho;
    const moneda = MONEDAS.reduce((a,b)=>Math.abs(fin-anclas[a])<=Math.abs(fin-anclas[b])?a:b);
    const v = importeCentimos(t.texto);
    if (Math.abs(fin-anclas[moneda]) < distancia*0.44 && t.x/ancho > anclas.PEN-distancia*0.9) {
      if (v === null || presentes.has(moneda)) { error = true; continue; }
      importes[moneda] = v; presentes.add(moneda);
    } else {
      if (v!==null && fin >= anclas.PEN-distancia*0.9) error=true;
      resto.push(t.texto);
    }
  }
  return { importes, presentes, texto:plano(resto.join(" ")), error };
}

/**
 * Interpreta solamente tablas declaradas por la plantilla. Los renglones ambiguos,
 * subtotales repetidos y faltantes son errores de revisión, nunca se descartan en silencio.
 */
export function extraerTablaCredito(lineas: Linea[], plantilla: PlantillaBanco, campos: Record<string, CampoExtraido>): TablaLeida {
  const reglas = plantilla.movimientos;
  const observaciones: string[] = [], erroresCuadre: string[] = [];
  const movimientos: Consumo[] = [], cuadre: CuadreMoneda[] = [];
  const corte = campos.fechaCierre?.valor;
  const inicio = campos.fechaInicio?.valor;
  const fallo = (s: string) => { if (!observaciones.includes(s)) observaciones.push(s); };
  const falloCuadre = (s: string) => { if (!erroresCuadre.includes(s)) erroresCuadre.push(s); };
  if (!reglas || typeof corte !== "string") return { movimientos, cuadre, observaciones:["Falta una tabla declarada o la fecha de cierre."], filas:0, completa:false, estructuraCompleta:false };
  if (lineas.some(l=>l.paginasSinTexto?.length)) fallo("El documento contiene páginas sin texto.");
  if (lineas.some(l=>l.trozos.some(t=>Math.abs(t.angulo??0)>0.05))) fallo("Hay texto no horizontal; revise la geometría del documento.");
  const referencia = fechaLocal(corte);
  let anclas: Anclas | null = null, pagina: number | undefined, ancho: number | undefined, rotacion: number | undefined;
  let seccion: Seccion | null = reglas.secciones.length ? null : "general";
  let anterior: Par | null = null, declarado: Par | null = null;
  const acumulado = cero(), parcial = cero();
  const cerradas = new Set<Seccion>();
  let filas = 0, totalVisto = false, cabecera = false;
  let cuotasResumen: Par | null = null;
  const cuotasDetalle = cero();
  const agregar = (c: Consumo, firmado: number) => { movimientos.push(c); acumulado[c.Moneda]+=firmado; parcial[c.Moneda]+=firmado; };
  for (const [i,l] of lineas.entries()) {
    const t = plano(l.texto);
    if (l.pagina !== pagina) {
      if (ancho !== undefined && (l.anchoPagina !== ancho || l.rotacion !== rotacion)) anclas = null;
      pagina=l.pagina; ancho=l.anchoPagina; rotacion=l.rotacion;
    }
    const nuevas = anclasDe(l,reglas);
    if (nuevas) { anclas=nuevas; cabecera=true; continue; }
    const sec = reglas.secciones.find(s=>empieza(t,s.etiquetas));
    if (sec) {
      if (!sec.etiquetas.some(e=>t===plano(e))) { fallo("Sección no contemplada: revise cuotas u otros detalles."); seccion=null; continue; }
      if (cerradas.has(sec.tipo) || (seccion && seccion !== sec.tipo)) fallo("Sección repetida o sin subtotal.");
      if (seccion !== sec.tipo) Object.assign(parcial,cero());
      seccion=sec.tipo; continue;
    }
    const esAnterior=empieza(t,reglas.saldoAnterior), esTotal=empieza(t,reglas.total);
    const esSubtotal = reglas.subtotales.length>0 && empieza(t,reglas.subtotales);
    const fecha = fechaInicial(t,referencia);
    if (!anclas) {
      if (esAnterior || esTotal || esSubtotal || (fecha && (cabecera || (seccion && seccion !== "general")))) fallo("Faltan columnas para interpretar una fila.");
      continue;
    }
    if (esAnterior || esTotal || esSubtotal) {
      const c=celdas(l,anclas);
      // Para validar una moneda, cero explícito es distinto de celda ausente.
      if (c.error || c.presentes.size !== 2) {
        falloCuadre("Saldo o subtotal sin los dos importes explícitos.");
        if (esTotal) totalVisto=true;
        if (esSubtotal && seccion && seccion!=="general") { cerradas.add(seccion); seccion=null; Object.assign(parcial,cero()); }
        continue;
      }
      if (esAnterior) { if(anterior) fallo("Saldo anterior repetido o varios ciclos."); anterior=c.importes; }
      else if (esTotal) { if(declarado) fallo("Total repetido o varios ciclos."); declarado=c.importes; totalVisto=true; }
      else {
        if (!seccion || seccion==="general" || cerradas.has(seccion)) { fallo("Subtotal sin una sección única."); continue; }
        const esperado = seccion==="pago" ? {PEN:Math.abs(parcial.PEN),USD:Math.abs(parcial.USD)} : parcial;
        const informado = seccion==="pago" ? {PEN:Math.abs(c.importes.PEN),USD:Math.abs(c.importes.USD)} : c.importes;
        if(!coincide(esperado,informado)) falloCuadre("Subtotal de "+seccion+" no coincide.");
        cerradas.add(seccion); seccion=null; Object.assign(parcial,cero());
      }
      continue;
    }
    if (reglas.ignorar.some(s=>empieza(t,[s]))) continue;
    if (!fecha && !seccion) continue;
    if (totalVisto && fecha) {
      // BCP presenta el cargo agregado antes del total y desglosa las cuotas después.
      // No añadirlo dos veces: el agregado ya participa en el cuadre de deuda.
      if (reglas.detalleCuotas !== "bcp-v1" || !cuotasResumen) { fallo("Hay movimientos después del total; revise el detalle."); continue; }
      const c=celdas(l,anclas);
      const f1=fechaInicial(c.texto,referencia), f2=f1 && fechaInicial(f1.resto,referencia);
      const detalle=f2 && /^(.+?)\s+([\d,.]+)\s+(\d{1,2}\/\d{1,2})\s+([\d,.]+)\s*%\s+([\d,.]+)\s+([\d,.]+)$/.exec(f2.resto);
      const cuota=detalle && leerCuota(detalle[3]);
      if (c.error || !c.presentes.size || !f1 || !f2 || !detalle || !cuota ||
          typeof inicio!=="string" || f1.fecha<inicio || f1.fecha>corte || f2.fecha>f1.fecha) { fallo("Detalle de cuota sin estructura completa."); continue; }
      const principal=importeCentimos(detalle[5]), interes=importeCentimos(detalle[6]);
      if (principal===null || interes===null || principal<0 || interes<0 || MONEDAS.filter(m=>c.importes[m]!==0).length!==1) { fallo("Importes de cuota ambiguos."); continue; }
      const moneda=MONEDAS.find(m=>c.importes[m]!==0)!;
      const valor=c.importes[moneda];
      if (valor<=0 || valor!==principal+interes || detalle[1].length>240) { fallo("Capital más interés no coincide con la cuota."); continue; }
      cuotasDetalle[moneda]+=valor; filas++;
      movimientos.push({Fecha:fechaDeCuota(f2.fecha,referencia),fechaOperacion:f2.fecha,fechaProceso:f1.fecha,
        Descripcion:detalle[1]+" "+detalle[3],Monto:valor/100,Moneda:moneda,tipo:"compra",naturaleza:"compra",cuota,periodo:corte,origen:{pagina:l.pagina,linea:i}});
      continue;
    }
    if (totalVisto || !seccion) { if(fecha && cabecera) fallo("Movimiento fuera de una sección declarada."); continue; }
    const c = celdas(l,anclas);
    const primera = fechaInicial(c.texto,referencia);
    const segunda=primera && reglas.fechas===2 ? fechaInicial(primera.resto,referencia) : null;
    let descripcion=(segunda??primera)?.resto ?? c.texto;
    const sinFecha = !primera && reglas.cargosSinFecha.some(e=>empieza(descripcion,[e]));
    if (!primera && sinFecha && !c.presentes.size && !c.error && reglas.cargosSinFecha.some(e=>plano(e)===descripcion)) continue;
    if (!primera && !sinFecha) {
      if (c.presentes.size || c.error || /\d[.,]\d{2}\b/.test(t) || (fecha && /\d/.test(t))) fallo("Fila monetaria sin fecha o estructura reconocida.");
      continue;
    }
    if (c.error || !c.presentes.size || (reglas.fechas===2 && primera && !segunda)) { fallo("Fila de movimientos incompleta o columnas ambiguas."); continue; }
    const operacion=segunda?.fecha??primera?.fecha??corte;
    const proceso=primera?.fecha??corte;
    if (typeof inicio !== "string" || proceso < inicio || proceso > corte || operacion > proceso) { fallo("Fecha fuera del ciclo o sin inicio explícito."); continue; }
    if (reglas.cuotasResumen.some(e=>empieza(descripcion,[e]))) {
      if (!reglas.detalleCuotas || cuotasResumen || MONEDAS.some(m=>c.importes[m]<0)) { fallo("Cuotas agregadas requieren revisar el detalle individual."); continue; }
      cuotasResumen=c.importes;
      for (const m of MONEDAS) acumulado[m]+=c.importes[m];
      continue;
    }
    if (/^SALDO A FAVOR|^PREPAGO CREDITO/.test(descripcion)) { fallo("Aplicación de saldo o prepago requiere revisión."); continue; }
    const esPago=seccion==="pago" || reglas.pagos.some(e=>empieza(descripcion,[e]));
    const devolucion=/\b(?:DEVOLUCION|EXTORNO|REEMBOLSO)\b/.test(descripcion);
    const cargo=seccion==="cargo" || sinFecha || /\b(?:INTERES(?:ES)?|COMISION|DESGRAVAMEN|MEMBRESIA|ITF|CARGO)\b/.test(descripcion);
    const cuota=leerCuota(descripcion);
    if (cuota) { fallo("Una cuota necesita confirmar fecha y monto de facturación."); }
    descripcion=descripcion.replace(/ (?:PE )?CONSUMO$| (?:PAGO|CARGO|DEVOLUCION)$/,"").trim();
    if (!descripcion || descripcion.length>255) { fallo("Descripción vacía o demasiado larga."); continue; }
    filas++;
    for (const moneda of MONEDAS) {
      const valor=c.importes[moneda]; if(!valor) continue;
      const abono=esPago||devolucion||valor<0;
      if (valor<0 && !esPago && !devolucion) fallo("Abono sin tipo de movimiento confirmado.");
      const naturaleza=esPago?"pago":abono?"devolucion":cargo?"cargo":"compra";
      agregar({ Fecha:operacion, fechaOperacion:operacion, fechaProceso:proceso, Descripcion:descripcion, Monto:Math.abs(valor)/100, Moneda:moneda,
        tipo:abono?"abono":cargo?"cargo":"compra", naturaleza, cuota, periodo:corte, origen:{pagina:l.pagina,linea:i} }, abono?-Math.abs(valor):valor);
    }
  }
  if (cuotasResumen && !coincide(cuotasResumen,cuotasDetalle)) fallo("El detalle de cuotas no coincide con el cargo agregado.");
  if (!cabecera) fallo("No se encontraron encabezados de moneda con coordenadas.");
  if (!filas) fallo("No se extrajeron filas de movimientos.");
  if (reglas.secciones.some(s=>!cerradas.has(s.tipo))) fallo("Falta comprobar algún subtotal de sección.");
  if (!anterior || !declarado) falloCuadre("Faltan saldos anterior y facturado explícitos por moneda.");
  else for (const moneda of MONEDAS) {
    const calculado=anterior[moneda]+acumulado[moneda], coincide=Number.isSafeInteger(calculado)&&calculado===declarado[moneda];
    cuadre.push({moneda,anterior:anterior[moneda],movimientos:acumulado[moneda],calculado,declarado:declarado[moneda],coincide});
    if(!coincide) falloCuadre("No coincide el saldo facturado en "+moneda+".");
  }
  if (declarado && typeof campos.pagoTotal?.valor==="number" && Math.round(campos.pagoTotal.valor*100)!==declarado.PEN) falloCuadre("El pago total PEN no coincide con el total facturado.");
  return {movimientos,cuadre,observaciones:[...observaciones,...erroresCuadre],filas,estructuraCompleta:observaciones.length===0,completa:observaciones.length+erroresCuadre.length===0};
}
