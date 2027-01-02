import { useEffect, useMemo, useRef, useState } from "react";
import { bancoDeTexto, billeteraDelConsumo, claveMes, coincidencias, conBilleteras, conOtroMedio, detectarBanco, entra, esDevolucion, esPagoTarjeta, importadosDe, importarSchema, internosDe, leerEstado, llegaACuentaSuya, MOTIVOS, otroBanco, porCorregir, porQueVacio, recibidosRegistrados, reemplazarFechas, salidaDelPago, sugerirCategoria, type Consumo, type EstadosTarjeta, type Linea, type LineaEstado, type ComprasSon, type Signos } from "@cf/shared";
import { CircleCheck, CreditCard, Loader2, TriangleAlert } from "lucide-react";
import { toast } from "sonner";

import { Estado } from "@/components/comun";
import { SubirPdf } from "@/components/subir-pdf";
import { ElegirTarjeta } from "@/components/tarjetas/elegir-tarjeta";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { apiRequest } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { esSuNumero, nombreTarjeta, tarjetaDelArchivo } from "@/lib/bancos";
import { usePagosDeCuentas } from "@/lib/conciliacion";
import { mensajeError, useCategorias, useRefrescar, useTarjetas, useRegistradas } from "@/lib/data";
import { avisarError } from "@/lib/errores";
import { guardarSaldo } from "@/lib/saldo-cuenta";
import { anotarImportacion } from "@/lib/importaciones";
import { formatDate, formatHora, formatMoney } from "@/lib/format";
import type { Tarjeta, Transaccion } from "@/lib/types";
import { useUI } from "@/lib/ui-store";
import { confirmar } from "@/lib/confirmar";
import { validar } from "@/lib/validar";

type Fila = Consumo & { id: number; /** Dinero que entro: un ingreso o algo que le devolvieron */ recibido: boolean; elegido: boolean; /** Si se marco sola al leer */ propuesto: boolean; repetido: boolean; /** Paga la deuda de una tarjeta: nunca es un gasto */ pago: boolean; corrige?: Transaccion; categoriaId: string; monto: string;
  /** Medio del gasto ya registrado con el que coincide, si fue otro */ conOtro?: Tarjeta;
  /** El banco nombra una billetera suya */ billetera?: ReturnType<typeof billeteraDelConsumo<Tarjeta>>;
};

const DIA = 86_400_000;
const contar = (n: number, uno: string, varios = `${uno}s`) => `${n} ${n === 1 ? uno : varios}`;
/** "2/6" -> " · quedan 4" */
const quedan = (cuota: string) => {
  const [n, de] = cuota.split("/").map(Number);
  return n === de ? " · última" : ` · queda${de - n === 1 ? "" : "n"} ${de - n}`;
};

/**
 * Lee el estado de cuenta, deja revisar la lista y guarda solo lo marcado. En automatico guarda
 * de frente lo nuevo y muestra la lista solo si hay algo que decidir.
 */
const ENLACE = "min-h-11 underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50";

export function ImportarEstado({ tarjeta: elegida, onCerrar }: { tarjeta: Tarjeta | null; onCerrar: () => void }) {
  /** La del archivo, si no es la que se eligio; "manual" si la cambio el usuario */
  const [asignada, setAsignada] = useState<{ tarjeta: Tarjeta; manual: boolean } | null>(null);
  /** Para volver a leerlo si se cambia de tarjeta */
  const [leidas, setLeidas] = useState<Linea[]>([]);
  const token = useAuth((s) => s.token);
  const refrescar = useRefrescar();
  const { data: categorias = [] } = useCategorias();
  const { data: todos } = useRegistradas();
  const { data: tarjetas } = useTarjetas();
  const usada = elegida && (asignada?.tarjeta ?? elegida);
  const tarjeta = usada && (tarjetas?.find((t) => t.Id === usada.Id) ?? usada); // con sus datos al dia
  // Lo pagado con una billetera vinculada tambien sale en el estado de esta tarjeta
  const movimientos = useMemo(() => todos && conBilleteras(tarjeta?.Id ?? 0, tarjetas ?? [], todos), [todos, tarjetas, tarjeta]);
  const [filas, setFilas] = useState<Fila[] | null>(null);
  const [ultimos4, setUltimos4] = useState<string | null>(null);
  const [vacio, setVacio] = useState(false);
  /** Solo si el archivo trae fechas sin anio y no dice de cuando es: se pregunta el mes */
  const [sinAnio, setSinAnio] = useState<{ lineas: Linea[]; mes: string } | null>(null);
  const [guardando, setGuardando] = useState(false);
  /** Gastos que ya entraron con este mismo archivo, en cualquier tarjeta */
  const [yaImportados, setYaImportados] = useState<Transaccion[]>([]);
  /** Movimientos que ya se conocian al leer el archivo */
  const vistos = useRef(new Set<number>());
  const { importarSolo, setImportarSolo, lineaEstado, setLineaEstado } = useUI();
  /** Pagos, cierres y Wardadito del archivo: no son gastos, se guardan aparte para relacionarlos con la deuda */
  const aparte = useRef<{ consumos: Consumo[]; cierres: EstadosTarjeta["cierres"]; /** Cuenta: lo que quedo en ella */ final?: { monto: number; hasta: string }; listo: boolean } | null>(null);
  function anotarPagos({ Id, Tipo }: Tarjeta, quitar = false) {
    const a = aparte.current;
    if (!a || (a.listo && !quitar) || Tipo === "B") return;
    a.listo = !quitar;
    const { internos, estadosTarjeta, setInternos, setEstadosTarjeta } = useUI.getState();
    const fechas = a.consumos.map((c) => c.Fecha).sort();
    const [desde, hasta] = [fechas[0], fechas.at(-1)!];
    if (Tipo === "C") {
      const previo = estadosTarjeta[Id] ?? { cierres: [], pagos: [] };
      const pagos = a.consumos.filter((c) => c.tipo === "abono" && c.Moneda === "PEN" && /\bPAGO\b/.test(c.Descripcion)).map(({ Fecha, Monto }) => ({ Fecha, Monto }));
      // Un pago puede caer en las fechas de dos estados: solo se reemplaza lo que este archivo cubre
      setEstadosTarjeta(Id, { pagos: reemplazarFechas(previo.pagos, quitar ? [] : pagos, pagos[0] ? pagos.reduce((m, p) => (p.Fecha < m ? p.Fecha : m), pagos[0].Fecha) : hasta, pagos.reduce((m, p) => (p.Fecha > m ? p.Fecha : m), "")),
        cierres: [...previo.cierres.filter((c) => !a.cierres.some((n) => n.hasta === c.hasta)), ...(quitar ? [] : a.cierres)] });
      return;
    }
    if (a.final) void guardarSaldo(Id, a.final, quitar);
    const nuevos = internosDe(a.consumos);
    setInternos(Id, reemplazarFechas(internos[Id] ?? [], quitar ? [] : nuevos, desde, hasta));
    const n = nuevos.filter((m) => m.tipo === "tarjeta").length;
    if (!quitar && nuevos.length) toast.success("Pagos y Wardadito relacionados", { description: `${contar(n, "pago")} de tarjeta y ${contar(nuevos.length - n, "movimiento")} del Wardadito. No se cuentan como gastos.` });
  }
  /** Lo que el archivo dice de la linea, hasta saber de que tarjeta es */
  const lineaLeida = useRef<LineaEstado | null>(null);
  function anotarLinea(tarjeta: Tarjeta) {
    const linea = lineaLeida.current;
    lineaLeida.current = null;
    const previa = lineaEstado[tarjeta.Id];
    if (!linea || tarjeta.Tipo !== "C" || (previa && previa.hasta > linea.hasta)) return;
    setLineaEstado(tarjeta.Id, linea);
    if (previa?.hasta !== linea.hasta || previa.utilizada !== linea.utilizada) toast.success("Línea consumida actualizada", { description: `${nombreTarjeta(tarjeta)} · ${formatMoney(linea.utilizada)} al ${formatDate(linea.hasta)}` });
  }
  /** Por que el modo automatico se detuvo a preguntar */
  const [duda, setDuda] = useState("");
  const [cuadre, setCuadre] = useState<ReturnType<typeof leerEstado>["total"]>(null);
  const [saldo, setSaldo] = useState<ReturnType<typeof leerEstado>["saldo"]>(null);
  /** El archivo es de este banco, y la tarjeta es de otro */
  const [ajeno, setAjeno] = useState<string | null>(null);
  /** Nombre del archivo recien subido: se anota una vez, no al cambiar de tarjeta o de mes */
  const porAnotar = useRef<string | null>(null);
  /** Estados que trae el archivo y el que se esta viendo; la lista muestra uno por vez */
  const [periodos, setPeriodos] = useState<ReturnType<typeof leerEstado>["periodos"]>([]);
  const [viendo, setViendo] = useState("");
  /** Si el archivo marca las compras en negativo, en positivo o no se sabe; `elegido` si lo dijo la persona */
  const [signos, setSignos] = useState<{ orden: Signos; elegido: boolean }>({ orden: "normal", elegido: false });
  /** Lo que dijo la persona se respeta al volver a leer el mismo archivo */
  const alReves: ComprasSon | undefined = !signos.elegido ? undefined : signos.orden === "todas" ? "todas" : signos.orden === "invertido";
  const [verTodo, setVerTodo] = useState(false);
  const [soloRecibido, setSoloRecibido] = useState(false);

  useEffect(() => {
    setFilas(null);
    setUltimos4(null);
    setVacio(false);
    setSinAnio(null);
    setDuda("");
    setAsignada(null);
    setLeidas([]);
    setSoloRecibido(false);
    setSignos({ orden: "normal", elegido: false });
  }, [elegida]);

  /** base: los movimientos, si se acaban de cambiar y la pantalla aun no los trae */
  function recibir(lineas: Linea[], mes?: string, manual?: Tarjeta, base = todos ?? [], alReves?: ComprasSon) {
    if (!elegida) return;
    const hallada = manual ? null : tarjetaDelArchivo(lineas.map((l) => l.texto), tarjetas ?? [], elegida);
    const tarjeta = manual ?? hallada?.tarjeta ?? elegida;
    setAsignada(manual || tarjeta.Id !== elegida.Id ? { tarjeta, manual: !!manual } : null);
    setLeidas(lineas);
    const movimientos = conBilleteras(tarjeta.Id, tarjetas ?? [], base);
    const [a, m] = (mes ?? claveMes(new Date())).split("-").map(Number);
    const { consumos: leido, ultimos4: leidos, anioSupuesto, total: comprobado, saldo: saldos, periodos: estados, signos: orden } = leerEstado(lineas, new Date(Math.min(new Date(a, m, 0).getTime(), Date.now())), tarjeta.Tipo !== "C", alReves);
    setSignos({ orden, elegido: alReves !== undefined });
    setSaldo(saldos);
    const banco = detectarBanco(lineas);
    // Si su numero ya dijo de que tarjeta es, no hay duda
    const deOtro = tarjeta.Tipo !== "B" && !hallada && !manual && otroBanco(banco, bancoDeTexto(tarjeta.Banco)) ? banco : null;
    setAjeno(deOtro);
    if (porAnotar.current) {
      const Motivo = !leido.length ? porQueVacio(lineas) : orden === "dudoso" ? "SIGNOS" : anioSupuesto ? "ANIO" : deOtro ? "BANCO" : comprobado && !comprobado.coincide ? "TOTAL" : saldos && !saldos.coincide ? "SALDO" : null;
      anotarImportacion(porAnotar.current, { Tipo: "ESTADO", Banco: banco, Motivo, Leidos: leido.length });
      porAnotar.current = null;
    }
    setVerTodo(false);
    // Un Plin a su nombre que va a un banco que no tiene en la app si es un gasto
    const consumos = leido.map((c) => (c.interno === "propio" && c.sale && /^(?:PLIN|YAPE|BIM)-/.test(c.Descripcion) && !llegaACuentaSuya(c.Descripcion, tarjeta.Id, tarjetas ?? []) ? { ...c, tipo: "compra" as const, interno: undefined } : c));
    setSinAnio(anioSupuesto ? { lineas, mes: mes ?? "" } : null);
    aparte.current = consumos.length ? { consumos, cierres: estados.flatMap((e) => (e.total ? [{ hasta: e.hasta, total: e.total.banco, ...(e.linea ? { utilizada: e.linea.utilizada, descontados: e.linea.pagos } : {}) }] : [])), final: anioSupuesto || tarjeta.Moneda !== "PEN" || consumos.some((c) => c.Moneda !== "PEN") ? undefined : saldos?.final, listo: false } : null;
    lineaLeida.current = estados[0]?.linea ?? null;
    // Con su numero no hay duda de que es suya; si no, espera a que se confirme al registrar
    if (leidos && tarjeta.Ultimos4 && esSuNumero(tarjeta, leidos)) { anotarLinea(tarjeta); if (consumos.length) anotarPagos(tarjeta); }
    setVacio(consumos.length === 0);
    if (!consumos.length) avisarError("No se encontraron consumos en el archivo importado");
    if (!consumos.length) return;
    const otroMedio = (i: number, m: Transaccion) => conOtroMedio(consumos[i].Descripcion, tarjeta.Id, m, tarjetas ?? []);
    const repetidos = new Map([...coincidencias(consumos, base, otroMedio), ...recibidosRegistrados(consumos, tarjeta.Tipo === "C" ? base.filter(esDevolucion) : base)]);
    const importados = importadosDe(consumos, base);
    setYaImportados(importados);
    // Lo registrado antes de guardar la hora la toma de este archivo
    void completarHoras([...repetidos].flatMap(([i, m]) => (consumos[i].Hora && !m.Hora && m.Fecha.slice(0, 10) === consumos[i].Fecha ? [{ Id: m.Id, Hora: consumos[i].Hora }] : [])));
    // Las cuentas no traen su numero de tarjeta: es suyo si sus gastos ya entraron aqui con este archivo
    if (importados.some((m) => conBilleteras(tarjeta.Id, tarjetas ?? [], [m])[0].TarjetaId === tarjeta.Id)) anotarPagos(tarjeta);
    vistos.current = new Set(base.map((m) => m.Id));
    const varios = estados.length > 1;
    const malos = porCorregir(consumos, movimientos, tarjeta.Id, otroMedio);
    const medio = (id?: number | null) => tarjetas?.find((t) => t.Id === id);
    // Un gasto ya anotado con una billetera se queda en ella, aunque tambien salga en esta cuenta
    for (const [i, m] of malos) if (tarjeta.Tipo !== "B" && medio(m.TarjetaId)?.Tipo === "B") malos.delete(i);
    const usos = consumos.map((c) => (tarjeta.Tipo !== "B" && c.tipo === "compra" ? billeteraDelConsumo(c.Descripcion, tarjetas ?? [], tarjeta.Id) : null));
    setUltimos4(leidos);
    setCuadre(comprobado);
    setPeriodos(estados);
    setViendo(varios ? estados[0].hasta : "");
    const deNombre = (nombre: string) => String(categorias.find((c) => c.Tipo === "I" && c.Nombre.toUpperCase() === nombre)?.Id ?? "");
    const nuevas: Fila[] = consumos.map((c, id) => {
      const recibido = c.tipo === "abono" && !c.interno && !(tarjeta.Tipo === "C" && /\bPAGO\b/.test(c.Descripcion));
      // En una cuenta o billetera, lo recibido es un ingreso salvo que la persona diga que se lo devolvieron
      const ingreso = !recibido || tarjeta.Tipo === "C" ? "" : (/\b(?:SUELDO|HABERES|REMUNERACION)/.test(c.Descripcion) && deNombre("SUELDO")) || deNombre("OTROS INGRESOS");
      return {
      ...c,
      id,
      recibido,
      propuesto: false,
      repetido: repetidos.has(id),
      conOtro: repetidos.get(id)?.TarjetaId === tarjeta.Id ? undefined : medio(repetidos.get(id)?.TarjetaId),
      billetera: usos[id],
      pago: c.interno === "tarjeta" || (tarjeta.Tipo === "C" && c.tipo === "abono" && !recibido),
      corrige: malos.get(id),
      elegido: (malos.has(id) && !repetidos.has(id)) || ((c.tipo !== "abono" || !!ingreso) && c.Moneda === "PEN" && !repetidos.has(id) && usos[id]?.uso !== "recarga"),
      categoriaId: ingreso || String(malos.get(id)?.CategoriaId ?? sugerirCategoria(c.Descripcion, categorias, movimientos)?.Id ?? ""),
      monto: c.Moneda === "PEN" ? c.Monto.toFixed(2) : "",
      };
    }).map((f) => ({ ...f, propuesto: f.elegido }));
    if (!importarSolo || manual) return setFilas(nuevas);

    const marcadas = nuevas.filter((f) => f.elegido);
    const motivo = orden === "dudoso" ? "no queda claro cuáles son compras y cuáles son pagos"
      : anioSupuesto ? "el archivo no indica el año"
      : leidos && tarjeta.Ultimos4 && !esSuNumero(tarjeta, leidos) ? "el archivo parece de otra tarjeta"
      : hallada && !hallada.segura && tarjeta.Id !== elegida.Id ? "el archivo es de una cuenta de ahorros y eligió otra tarjeta"
      : deOtro ? `el archivo es de ${deOtro} y eligió ${nombreTarjeta(tarjeta)}`
      : varios && nuevas.some((f) => f.elegido) ? `el archivo trae ${estados.length} estados de cuenta`
      : nuevas.some((f) => f.Moneda === "USD" && f.tipo !== "abono") ? "hay consumos en dólares y falta su monto en soles"
      : comprobado && !comprobado.coincide ? "la suma leída no coincide con el total del banco"
      : saldos && !saldos.coincide ? "los saldos del banco no cuadran con lo leído"
      : marcadas.some((f) => f.corrige) ? "hay gastos que usted registró con datos distintos a los del banco"
      : pagoQueCubre(marcadas, tarjeta) ? "ya registró un pago que puede cubrir estos consumos"
      : marcadas.length > 1000 ? "son más de 1000 movimientos"
      : marcadas.some((f) => !f.categoriaId) ? "falta la categoría de algún consumo" : "";
    if (!motivo && !marcadas.length) {
      toast.info("No hay consumos nuevos", { description: `${nombreTarjeta(tarjeta)} · Todo lo del archivo ya estaba registrado.`, ...(importados.length ? { duration: 12_000, action: { label: "Retirarlo", onClick: () => void retirar(importados) } } : {}) });
      return onCerrar();
    }
    setDuda(motivo);
    if (motivo) return setFilas(nuevas);
    void guardar(marcadas, nuevas.length - marcadas.length, tarjeta, nuevas).then((ok) => !ok && setFilas((l) => l ?? nuevas));
  }

  async function completarHoras(Horas: { Id: number; Hora: string }[]) {
    try {
      let n = 0;
      for (let i = 0; i < Horas.length; i += 1000) n += (await apiRequest<{ anotadas: number }>("/transacciones/horas", { method: "POST", body: { Horas: Horas.slice(i, i + 1000) }, token })).anotadas;
      if (!n) return;
      await refrescar("transacciones");
      toast.success(`Hora agregada a ${contar(n, "movimiento")}`);
    } catch (e) {
      toast.error(mensajeError(e, "No se pudo agregar la hora"));
    }
  }

  const cambiar = (id: number, dato: Partial<Fila>) => setFilas((l) => l && l.map((f) => (f.id === id ? { ...f, ...dato } : f)));
  const delEstado = useMemo(() => filas?.filter((f) => !viendo || f.periodo === viendo) ?? [], [filas, viendo]);
  const recibidas = delEstado.filter((f) => f.recibido);
  /** Lo que no pide nada: ya esta registrado o es un pago. Queda a un toque, por si se detecto mal */
  const resuelto = (f: Fila) => !f.elegido && (f.pago || (f.repetido && !f.corrige));
  const resueltas = delEstado.filter(resuelto);
  const plegar = resueltas.length > 0 && resueltas.length < delEstado.length;
  const visibles = soloRecibido && recibidas.length ? recibidas : plegar && !verTodo ? delEstado.filter((f) => !resuelto(f)) : delEstado;
  const releer = (son: ComprasSon) => recibir(leidas, sinAnio?.mes || undefined, tarjeta ?? undefined, todos, son);
  const marcadasAqui = delEstado.filter((f) => f.elegido).length;
  /** Deja fuera todo el estado que se ve, o vuelve a marcar lo que se propuso */
  const alternarEstado = () => setFilas((l) => l && l.map((f) => (f.periodo === viendo ? { ...f, elegido: marcadasAqui ? false : f.propuesto } : f)));
  const sinCuadrar = periodos.filter((p) => p.total && !p.total.coincide);
  const elegidas = useMemo(() => filas?.filter((f) => f.elegido) ?? [], [filas]);
  const gastos = categorias.filter((c) => c.Tipo === "G");
  const ingresos = categorias.filter((c) => c.Tipo === "I");
  /** Una devolucion se guarda como un gasto en negativo: se resta de lo gastado */
  const seDevolvio = (f: Fila) => f.recibido && gastos.some((c) => String(c.Id) === f.categoriaId);
  const sumar = (lista: Fila[]) => lista.reduce((s, f) => s + (Number(f.monto) || 0), 0);
  const grupos = (lista: Fila[]) => ({ gastos: lista.filter((f) => !f.recibido), ingresos: lista.filter((f) => f.recibido && !seDevolvio(f)), devueltos: lista.filter(seDevolvio) });
  const total = grupos(elegidas);
  const otraTarjeta = !!ultimos4 && !!tarjeta?.Ultimos4 && !esSuNumero(tarjeta, ultimos4);
  const desconocida = otraTarjeta && !tarjetas?.some((t) => esSuNumero(t, ultimos4));
  // Un pago guardado antes puede ser de los consumos que ahora se importan: se contarian dos veces
  const pagoQueCubre = (lista: Fila[], de = tarjeta) => conBilleteras(de?.Id ?? 0, tarjetas ?? [], todos ?? []).find((m) => m.TarjetaId === de?.Id && esPagoTarjeta(m.Descripcion)
    && lista.some((f) => f.tipo !== "abono" && f.Fecha <= m.Fecha.slice(0, 10) && Date.parse(m.Fecha.slice(0, 10)) - Date.parse(f.Fecha) <= 45 * DIA));
  const pagoPrevio = pagoQueCubre(elegidas);

  /** La tarjeta se renovo: sus estados con el numero anterior ya se reconocen solos */
  async function recordarNumero() {
    if (!tarjeta || !ultimos4) return;
    setGuardando(true);
    try {
      await apiRequest(`/tarjetas/${tarjeta.Id}/numeros-anteriores`, { method: "PUT", body: { Numeros: [...(tarjeta.NumerosAnteriores ?? []), ultimos4] }, token });
      await refrescar("tarjetas");
      toast.success("Número anterior guardado", { description: `•• ${ultimos4} ahora es ${nombreTarjeta(tarjeta)}` });
    } catch (e) {
      toast.error(mensajeError(e, "No se pudo guardar el número anterior"));
    } finally {
      setGuardando(false);
    }
  }

  /** En grupos, por el limite de la API */
  const porGrupos = async (ruta: string, Ids: number[], extra = {}) => {
    for (let i = 0; i < Ids.length; i += 1000) await apiRequest(ruta, { method: "POST", body: { Ids: Ids.slice(i, i + 1000), ...extra }, token });
  };
  const resumen = (lista: Transaccion[]) => {
    const texto = (l: Transaccion[], uno: string) => (l.length ? [`${contar(l.length, uno)} · ${formatMoney(l.reduce((s, m) => s + Math.abs(m.Monto), 0))}`] : []);
    return [...texto(lista.filter((m) => !entra(m)), "gasto"), ...texto(lista.filter(entra), "recibido")].join(" y ");
  };

  /** Elimina lo que entro con el archivo y lo muestra otra vez como nuevo, por si se importo mal */
  async function retirar(lista: Transaccion[]) {
    const donde = [...new Set(lista.map((m) => m.TarjetaId))].map((id) => tarjetas?.find((t) => t.Id === id)).flatMap((t) => (t ? [nombreTarjeta(t)] : []));
    if (!(await confirmar("¿Retirar lo importado?", `${resumen(lista)}${donde.length ? `, en ${donde.join(" y ")}` : ""}. Se eliminan todos los que entraron con este archivo; lo que anotó a mano se queda. No se puede deshacer.`, "Retirar"))) return;
    setGuardando(true);
    try {
      await porGrupos("/transacciones/retirar", lista.map((m) => m.Id));
      toast.success("Importación retirada", { description: resumen(lista) });
      const fuera = new Set(lista.map((m) => m.Id));
      for (const t of tarjetas ?? []) if (lista.some((m) => m.TarjetaId === t.Id)) anotarPagos(t, true);
      if (tarjeta && leidas.length) recibir(leidas, sinAnio?.mes || undefined, tarjeta, todos?.filter((m) => !fuera.has(m.Id)), alReves);
    } catch (e) {
      toast.error(mensajeError(e, "No se pudo retirar"));
    } finally {
      await refrescar("transacciones");
      setGuardando(false);
    }
  }

  /** Lo que entro con este archivo en otra tarjeta. Lo de una billetera se queda en ella: ahi se pago */
  const enOtra = yaImportados.filter((m) => m.TarjetaId !== tarjeta?.Id && tarjetas?.find((t) => t.Id === m.TarjetaId)?.Tipo !== "B");
  const origenes = [...new Set(enOtra.map((m) => m.TarjetaId))].map((id) => tarjetas?.find((t) => t.Id === id)).map((t) => (t ? nombreTarjeta(t) : "ninguna tarjeta"));

  async function pasarAqui() {
    if (!tarjeta) return;
    setGuardando(true);
    try {
      await porGrupos("/transacciones/mover", enOtra.map((m) => m.Id), { TarjetaId: tarjeta.Id });
      toast.success(`Gastos pasados a ${nombreTarjeta(tarjeta)}`, { description: resumen(enOtra) });
      const movidos = new Set(enOtra.map((m) => m.Id));
      for (const t of tarjetas ?? []) if (enOtra.some((m) => m.TarjetaId === t.Id)) anotarPagos(t, true);
      recibir(leidas, sinAnio?.mes || undefined, tarjeta, todos?.map((m) => (movidos.has(m.Id) ? { ...m, TarjetaId: tarjeta.Id } : m)), alReves);
    } catch (e) {
      toast.error(mensajeError(e, "No se pudieron pasar"));
    } finally {
      await refrescar("transacciones");
      setGuardando(false);
    }
  }

  async function quitarPago(pago: NonNullable<typeof pagoPrevio>) {
    if (!(await confirmar("¿Eliminar el pago?", `${pago.Descripcion} · ${formatMoney(pago.Monto)} · ${formatDate(pago.Fecha)}. Ya no se restará por separado, solo con sus consumos. No se puede deshacer.`))) return;
    try {
      await apiRequest(`/transacciones/${pago.Id}`, { method: "DELETE", token });
      await refrescar("transacciones");
      toast.success("Pago eliminado", { description: formatMoney(pago.Monto) });
    } catch (e) {
      toast.error(mensajeError(e, "No se pudo eliminar"));
    }
  }

  const deCuentas = usePagosDeCuentas();
  /** La salida de su debito que corresponde a un pago que recibio la tarjeta */
  const deDonde = (f: Fila) => {
    const p = salidaDelPago(f, tarjeta?.Id ?? 0, deCuentas);
    const cuenta = p && tarjetas?.find((t) => t.Id === p.cuentaId);
    return cuenta ? `Salió de ${nombreTarjeta(cuenta)} el ${formatDate(p.Fecha)}${p.Hora ? `, ${formatHora(p.Hora)}` : ""}` : "Aún no se ve su salida en ninguna cuenta";
  };

  const destino = tarjeta;
  /** true si se guardo */
  async function guardar(elegidas: Fila[], omitidos = 0, tarjeta = destino, lista = filas): Promise<boolean> {
    if (!tarjeta) return false;
    const incompleta = elegidas.find((f) => !Number(f.monto) || !f.categoriaId);
    if (incompleta) {
      if (incompleta.periodo && periodos.length > 1) setViendo(incompleta.periodo);
      toast.error(`Complete el monto en soles y la categoría de "${incompleta.Descripcion}"`);
      return false;
    }
    const correcciones = elegidas.filter((f) => f.corrige);
    const nuevos = elegidas.filter((f) => !f.corrige);
    // La API recibe hasta 1000 por vez
    const envioPor = Array.from({ length: Math.ceil(nuevos.length / 1000) }, (_, i) => nuevos.slice(i * 1000, (i + 1) * 1000));
    const envios = envioPor.map((g) => validar(importarSchema, {
      TarjetaId: tarjeta.Id,
      Movimientos: g.map((f) => ({ CategoriaId: Number(f.categoriaId), Monto: seDevolvio(f) ? -Number(f.monto) : Number(f.monto), Fecha: f.Fecha, Descripcion: f.Descripcion, ...(f.Hora ? { Hora: f.Hora } : {}),
        // Lo que se pago con Yape queda como Yape, no como la cuenta de donde salio
        ...(f.billetera?.uso === "gasto" ? { TarjetaId: f.billetera.billetera.Id } : {}) })),
    }));
    if (envios.some((d) => !d)) return false;
    setGuardando(true);
    try {
      // Pudo registrarse desde otra ventana mientras esta lista seguia abierta
      const ahora = await apiRequest<Transaccion[]>("/transacciones", { token });
      let llegados = ahora.filter((m) => !vistos.current.has(m.Id));
      const hallados: Transaccion[] = [];
      const repetidas = new Set<number>();
      for (const f of nuevos) {
        const [m] = importadosDe([f], llegados);
        if (!m) continue;
        llegados = llegados.filter((x) => x !== m);
        hallados.push(m);
        repetidas.add(f.id);
      }
      vistos.current = new Set(ahora.map((m) => m.Id));
      if (hallados.length) {
        setFilas(lista && lista.map((f) => (repetidas.has(f.id) ? { ...f, elegido: false, propuesto: false, repetido: true } : f)));
        setYaImportados((l) => [...l, ...hallados]);
        await refrescar("transacciones");
        toast.warning(`${resumen(hallados)} ya se registr${hallados.length === 1 ? "ó" : "aron"} desde otra ventana`, { description: "No se guardó nada ahora. Revise la lista antes de continuar." });
        return false;
      }
      // Primero lo corregido: si algo falla, repetirlo no duplica nada
      for (const f of correcciones) {
        await apiRequest(`/transacciones/${f.corrige!.Id}`, { method: "PATCH", body: { Monto: Number(f.monto), Fecha: f.Fecha, CategoriaId: Number(f.categoriaId), ...(f.corrige!.TarjetaId === tarjeta.Id ? {} : { TarjetaId: tarjeta.Id }) }, token });
      }
      for (const [i, body] of envios.entries()) {
        const { Ids } = await apiRequest<{ Ids?: number[] }>("/transacciones/importar", { method: "POST", body, token });
        Ids?.forEach((id) => vistos.current.add(id));
        // Si el siguiente grupo falla, este ya no se vuelve a enviar
        const guardados = new Set(envioPor[i].map((f) => f.id));
        if (i < envios.length - 1) setFilas((l) => l && l.map((f) => (guardados.has(f.id) ? { ...f, elegido: false, propuesto: false, repetido: true } : f)));
      }
      await refrescar("transacciones");
      anotarLinea(tarjeta);
      anotarPagos(tarjeta);
      const hecho = grupos(elegidas);
      const recibido = hecho.ingresos.length + hecho.devueltos.length;
      const cuenta = (n: number, como: string) => (n ? [`${contar(n, "gasto")} ${como}${n === 1 ? "" : "s"}`] : []);
      const montos = [...(hecho.gastos.length ? [formatMoney(sumar(hecho.gastos))] : []), ...(hecho.ingresos.length ? [`Ingresos ${formatMoney(sumar(hecho.ingresos))}`] : []), ...(hecho.devueltos.length ? [`Le devolvieron ${formatMoney(sumar(hecho.devueltos))}`] : [])];
      toast.success([...cuenta(nuevos.length - recibido, "registrado"), ...cuenta(correcciones.length, "corregido"), ...(recibido ? [`${contar(recibido, "recibido")}${nuevos.length > recibido ? "" : " registrado" + (recibido === 1 ? "" : "s")}`] : [])].join(" y "), {
        description: `${nombreTarjeta(tarjeta)} · ${montos.join(" · ")}${omitidos ? ` · ${omitidos} sin registrar (pagos, recargas o repetidos)` : ""}`,
      });
      onCerrar();
      return true;
    } catch (e) {
      toast.error(mensajeError(e, "No se pudo registrar"));
      return false;
    } finally {
      setGuardando(false);
    }
  }

  return (
    <Dialog open={!!tarjeta} onOpenChange={(a) => !a && !guardando && onCerrar()}>
      <DialogContent className={`flex max-h-[min(92dvh,calc(100dvh-2*env(safe-area-inset-top)))] flex-col overflow-hidden ${filas ? "sm:max-w-3xl" : "sm:max-w-md"}`}>
        <DialogHeader>
          <DialogTitle>{filas ? "Revise sus consumos" : "Importar estado de cuenta"}</DialogTitle>
          <DialogDescription>
            {tarjeta && nombreTarjeta(tarjeta)} · {filas ? recibidas.length ? "Quite la marca de lo que no quiera registrar." : "Marque solo lo que quiera registrar como gasto." : "Puede traer varios meses. Si es de otra tarjeta suya, se reconoce sola."}
          </DialogDescription>
        </DialogHeader>

        {!filas ? (
          <>
            <button type="button" role="switch" aria-checked={importarSolo} aria-describedby="importar-solo" disabled={guardando} onClick={() => setImportarSolo(!importarSolo)}
              className="group flex min-h-14 items-center justify-between gap-4 rounded-xl border border-border px-4 py-3 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50">
              <span className="min-w-0">
                <span className="block text-sm font-semibold">Registrar automáticamente</span>
                <span id="importar-solo" className="block text-xs text-muted-foreground">{importarSolo ? "Guarda lo nuevo al subir el archivo. Solo le pregunta si hay una duda." : "Verá la lista para revisarla antes de guardar."}</span>
              </span>
              <span aria-hidden="true" className="flex h-7 w-12 shrink-0 items-center rounded-full bg-zinc-400 p-0.5 transition-colors duration-200 group-aria-checked:bg-primary dark:bg-zinc-600">
                <span className="size-6 rounded-full bg-white shadow-sm transition-transform duration-200 group-aria-checked:translate-x-5 dark:group-aria-checked:bg-zinc-900" />
              </span>
            </button>
            {guardando ? <p role="status" className="flex items-center justify-center gap-2 py-8 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" aria-hidden="true" /> Registrando sus consumos…</p> : movimientos && categorias.length > 0 ? <SubirPdf excel onLineas={(l, nombre) => { porAnotar.current = nombre; recibir(l); }} /> : <p className="py-8 text-center text-sm text-muted-foreground">Cargando sus movimientos...</p>}
            {tarjeta?.Tipo === "B" && !guardando && <p className="rounded-xl bg-muted p-3 text-sm">{/yape/i.test(tarjeta.Banco) ? "En Yape: Mostrar movimientos, Ver todos y el ícono del sobre. Se lo envía a su correo; descárguelo y súbalo aquí." : `Descargue sus movimientos desde ${tarjeta.Banco} en PDF o Excel y súbalos aquí.`}</p>}
            {!guardando && <p className="text-xs text-muted-foreground">¿Importó uno por error o en otra tarjeta? Súbalo otra vez para pasarlo o retirarlo.</p>}
            {vacio && <p role="alert" className="text-sm text-destructive">No se encontraron consumos: {MOTIVOS[porQueVacio(leidas)].toLowerCase()}. Verifique que sea el estado de cuenta con el detalle de movimientos.</p>}
          </>
        ) : (
          <>
            {otraTarjeta && (
              <div role="alert" className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl bg-destructive/10 p-3 text-sm text-destructive">
                <p className="flex min-w-0 flex-1 basis-60 gap-2">
                  <TriangleAlert className="mt-px size-4 shrink-0" aria-hidden="true" />
                  El archivo es de la tarjeta •• {ultimos4}, pero se registrará en la •• {tarjeta?.Ultimos4}.{desconocida && " ¿Es la misma, con el número que tenía antes de renovarla?"}
                </p>
                {desconocida && <Button type="button" variant="outline" className="h-11 px-4 text-foreground max-sm:w-full" disabled={guardando} onClick={() => void recordarNumero()}>Sí, es la misma</Button>}
              </div>
            )}
            {(otraTarjeta || asignada || ajeno) && tarjeta && (
              <div className="flex flex-col gap-2 rounded-xl bg-muted p-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
                <Label htmlFor="estado-tarjeta" className="leading-snug">{ajeno ? `El archivo es de ${ajeno}. Se registrará en:` : asignada && !asignada.manual ? "El archivo es de otra tarjeta. Se registrará en:" : "Se registrará en:"}</Label>
                <ElegirTarjeta id="estado-tarjeta" tarjetas={tarjetas ?? []} valor={String(tarjeta.Id)} disabled={guardando} className="sm:w-64 md:text-sm"
                  alElegir={(v) => { const t = tarjetas?.find((x) => x.Id === Number(v)); if (t) recibir(leidas, sinAnio?.mes || undefined, t, undefined, alReves); }} />
              </div>
            )}
            {yaImportados.length > 0 && tarjeta && (enOtra.length > 0 || verTodo || !plegar) && (
              <div role="status" className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl bg-muted p-3 text-sm">
                <p className="min-w-0 flex-1 basis-60">
                  {enOtra.length ? <>Este archivo ya se importó en <strong className="font-semibold">{origenes.join(" y ")}</strong>: {resumen(enOtra)}.</> : <>Este archivo ya se importó: {resumen(yaImportados)}.</>}
                </p>
                <div className="flex flex-wrap gap-2 max-sm:w-full max-sm:*:flex-1">
                  {enOtra.length > 0 && tarjeta.Tipo !== "B" && <Button type="button" className="h-11 px-4" disabled={guardando} onClick={() => void pasarAqui()}>Pasar a {nombreTarjeta(tarjeta)}</Button>}
                  <Button type="button" variant="outline" className="h-11 px-4" disabled={guardando} onClick={() => void retirar(yaImportados)}>Retirar</Button>
                </div>
              </div>
            )}
            {signos.orden === "dudoso" && (
              <div role="alert" className="flex flex-col gap-3 rounded-xl border border-border p-3 text-sm">
                <p className="font-semibold">¿Cuáles son sus compras en este archivo?</p>
                <div className="flex flex-wrap gap-2 max-sm:flex-col">
                  {([["Todas", "todas"], ["Las positivas", false], ["Las negativas", true]] as const).map(([nombre, son]) => <Button key={nombre} type="button" variant="outline" className="h-11 flex-1 px-4" disabled={guardando} onClick={() => releer(son)}>{nombre}</Button>)}
                </div>
              </div>
            )}
            {duda && signos.orden !== "dudoso" && <p role="status" className="text-sm text-muted-foreground">Revise antes de guardar: {duda}.</p>}
            {cuadre && (cuadre.coincide ? (
              <p className="flex items-center gap-2 text-sm text-positivo"><CircleCheck className="size-4 shrink-0" aria-hidden="true" /> {periodos.length > 1 ? `La lectura coincide con los totales del banco en los ${periodos.length} estados` : `La lectura coincide con el total del banco: ${formatMoney(cuadre.banco)}`}</p>
            ) : (
              <p role="alert" className="rounded-xl bg-destructive/10 p-3 text-sm text-destructive">
                {periodos.length > 1 ? `No cuadra con el banco el estado que cierra el ${sinCuadrar.map((p) => formatDate(p.hasta)).join(", ")}.` : `Se leyeron ${formatMoney(cuadre.leido)} en consumos, pero el banco indica ${formatMoney(cuadre.banco)}.`} Puede faltar o sobrar algo: compare la lista con su PDF antes de guardar.
              </p>
            ))}
            {saldo && !cuadre?.coincide && (saldo.coincide ? (
              <p className="flex items-center gap-2 text-sm text-positivo"><CircleCheck className="size-4 shrink-0" aria-hidden="true" /> Los saldos del banco cuadran con lo leído</p>
            ) : (
              <p role="alert" className="rounded-xl bg-destructive/10 p-3 text-sm text-destructive">
                {saldo.falla ? `El saldo deja de cuadrar el ${formatDate(saldo.falla.Fecha)}, en «${saldo.falla.Descripcion}».` : "El saldo final del banco no cuadra con lo leído."} Puede faltar o sobrar un movimiento: compare esa parte con su archivo antes de guardar.
              </p>
            ))}
            {pagoPrevio && (
              <div role="alert" className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl bg-destructive/10 p-3 text-sm text-destructive">
                <p className="min-w-0 flex-1 basis-60">Ya registró un pago de {formatMoney(pagoPrevio.Monto)} del {formatDate(pagoPrevio.Fecha)}. Si cubre estos consumos, elimínelo para no restarlo dos veces.</p>
                <Button type="button" variant="outline" className="h-11 px-4" disabled={guardando} onClick={() => void quitarPago(pagoPrevio)}>Eliminar ese pago</Button>
              </div>
            )}
            {sinAnio && (
              <div className="flex flex-col gap-2 rounded-xl bg-muted p-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
                <Label htmlFor="estado-mes" className="leading-snug">El archivo no indica el año. ¿De qué mes es?</Label>
                <Input id="estado-mes" type="month" max={claveMes(new Date())} value={sinAnio.mes} disabled={guardando} onChange={(e) => e.target.value && recibir(sinAnio.lineas, e.target.value, asignada?.manual ? asignada.tarjeta : undefined, undefined, alReves)} className="h-11 bg-card sm:w-48" />
              </div>
            )}
            {viendo && (
              <div className="flex flex-wrap items-end gap-2">
                <div className="min-w-0 flex-1 basis-56 space-y-1.5">
                  <Label htmlFor="estado-periodo">Estado de cuenta que está viendo</Label>
                  <select id="estado-periodo" value={viendo} onChange={(e) => setViendo(e.target.value)}
                    className="h-11 w-full rounded-lg border border-border bg-card px-3 text-base outline-none focus-visible:ring-2 focus-visible:ring-ring md:text-sm">
                    {periodos.map((p) => {
                      const suyas = filas.filter((f) => f.periodo === p.hasta);
                      return <option key={p.hasta} value={p.hasta}>Cierre {formatDate(p.hasta)} · {suyas.filter((f) => f.elegido).length} de {suyas.length} marcados</option>;
                    })}
                  </select>
                </div>
                <Button type="button" variant="outline" className="h-11 px-4 max-sm:flex-1" disabled={guardando || (!marcadasAqui && !delEstado.some((f) => f.propuesto))} onClick={alternarEstado}>{marcadasAqui ? "No registrar este estado" : "Incluir este estado"}</Button>
              </div>
            )}
            {recibidas.length > 0 && (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl bg-muted p-3 text-sm">
                <p className="min-w-0 flex-1 basis-60">
                  <strong className="font-semibold">Recibió {formatMoney(recibidas.reduce((s, f) => s + (f.Moneda === "PEN" ? f.Monto : 0), 0))}</strong> en {contar(recibidas.length, "movimiento")}.{" "}
                  {tarjeta?.Tipo === "C" ? "Si le devolvieron una compra, márquela para restarla." : "Se guarda como ingreso. Si le devolvieron algo que usted pagó, elija «Me devolvieron»."}
                </p>
                <Button type="button" variant="outline" aria-pressed={soloRecibido} className="h-11 px-4 max-sm:w-full" onClick={() => setSoloRecibido(!soloRecibido)}>{soloRecibido ? "Ver todo" : "Ver solo lo recibido"}</Button>
              </div>
            )}
            <ul aria-label="Consumos encontrados" className="-mx-1 min-h-0 flex-1 divide-y divide-border overflow-y-auto px-1">
              {visibles.map((f) => (
                <li key={f.id} className={`grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-2 py-3 sm:grid-cols-[auto_minmax(0,1fr)_11rem_8rem] sm:items-center ${f.elegido || f.pago ? "" : "text-muted-foreground"}`}>
                  {f.pago ? <span className="flex size-11 items-center justify-center"><CreditCard aria-hidden="true" className="size-5" /></span> : <label className="flex size-11 cursor-pointer items-center justify-center">
                    <input type="checkbox" checked={f.elegido} onChange={(e) => cambiar(f.id, { elegido: e.target.checked })} aria-label={`Registrar ${f.Descripcion}`} className="size-5 accent-primary" />
                  </label>}
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium" title={f.Descripcion}>{f.Descripcion}</p>
                    <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground tabular-nums">
                      {formatDate(f.Fecha)}
                      {f.repetido && <Estado tono="neutro">Ya registrado{f.conOtro && ` con ${nombreTarjeta(f.conOtro)}`}</Estado>}
                      {!f.repetido && f.billetera && <Estado tono="neutro">{f.billetera.uso === "gasto" ? `Pagado con ${nombreTarjeta(f.billetera.billetera)}` : `Recarga de ${nombreTarjeta(f.billetera.billetera)}: no es un gasto`}</Estado>}
                      {f.pago ? tarjeta?.Tipo === "C" && <span>{deDonde(f)}</span> : f.interno ? <Estado tono="neutro">Entre sus cuentas: no es un gasto</Estado> : f.tipo === "abono" && <Estado tono="bien">{tarjeta?.Tipo === "C" ? "Pago o devolución" : "Dinero recibido"}</Estado>}
                      {f.porProcesar && !f.repetido && <Estado tono="neutro">Por procesar</Estado>}
                      {f.tipo === "cargo" && <Estado tono="mal">Interés o comisión</Estado>}
                      {f.cuota && <Estado tono="neutro">Cuota {f.cuota}{quedan(f.cuota)}</Estado>}
                      {f.Moneda === "USD" && <Estado tono="neutro">US$ {f.Monto.toFixed(2)}</Estado>}
                    </p>
                    {f.corrige && (
                      <p className="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-foreground">
                        <span>
                          <strong className="font-semibold">{f.repetido ? `Marque para ponerle esta ${tarjeta?.Tipo === "B" ? "billetera" : "tarjeta"}:` : "Corrige lo que registró:"}</strong> {formatMoney(f.corrige.Monto)} · {formatDate(f.corrige.Fecha)}
                          {f.corrige.TarjetaId !== tarjeta?.Id && (f.corrige.TarjetaId ? " · otra tarjeta" : " · sin tarjeta")}
                        </span>
                        {/* Dos compras iguales el mismo dia con dos tarjetas son dos gastos */}
                        <button type="button" aria-label={`Es otro gasto: ${f.Descripcion}`} onClick={() => cambiar(f.id, { corrige: undefined, ...(f.repetido ? { repetido: false, conOtro: undefined, elegido: true } : {}) })} className="min-h-11 font-semibold underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-ring sm:min-h-8">Es otro gasto</button>
                      </p>
                    )}
                  </div>
                  {f.pago ? (
                    <>
                      <p className="col-start-2 text-sm sm:col-start-auto">Pago de tarjeta</p>
                      <p className="col-start-2 text-sm font-semibold tabular-nums sm:col-start-auto sm:pr-3 sm:text-right">{f.Moneda === "USD" ? `US$ ${f.Monto.toFixed(2)}` : formatMoney(f.Monto)}</p>
                    </>
                  ) : <>
                  <select aria-label={`Categoría de ${f.Descripcion}`} value={f.categoriaId} disabled={!f.elegido} onChange={(e) => cambiar(f.id, { categoriaId: e.target.value })}
                    className="col-start-2 h-11 w-full min-w-0 rounded-lg border border-border bg-card px-2 text-base outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60 sm:col-start-auto md:text-sm">
                    {f.recibido ? (
                      <>
                        {tarjeta?.Tipo !== "C" && ingresos.map((c) => <option key={c.Id} value={c.Id}>{c.Nombre === "Otros ingresos" ? "Ingreso" : `Ingreso: ${c.Nombre}`}</option>)}
                        <option value={seDevolvio(f) ? f.categoriaId : (sugerirCategoria(f.Descripcion, categorias)?.Id ?? "")}>Me devolvieron</option>
                      </>
                    ) : (
                      <>
                        <option value="">Categoría</option>
                        {gastos.map((c) => <option key={c.Id} value={c.Id}>{c.Nombre}</option>)}
                      </>
                    )}
                  </select>
                  <div className="relative col-start-2 sm:col-start-auto">
                  <span aria-hidden="true" className={`pointer-events-none absolute inset-y-0 left-3 flex items-center text-sm font-medium text-muted-foreground ${f.elegido ? "" : "opacity-50"}`}>S/</span>
                  <Input aria-label={`Monto en soles de ${f.Descripcion}`} type="number" inputMode="decimal" min="0.01" step="0.01" placeholder="0.00" value={f.monto} disabled={!f.elegido}
                    onChange={(e) => cambiar(f.id, { monto: e.target.value })}
                    onBlur={() => Number(f.monto) && cambiar(f.id, { monto: Number(f.monto).toFixed(2) })}
                    className="h-11 pl-9 text-right font-semibold tabular-nums [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none" />
                  </div>
                  </>}
                </li>
              ))}
            </ul>
            {(plegar || signos.orden === "invertido" || signos.elegido) && (
              <div className="flex flex-wrap items-center justify-between gap-x-4 text-sm">
                {plegar && !soloRecibido && <button type="button" aria-pressed={verTodo} onClick={() => setVerTodo(!verTodo)} className={`${ENLACE} font-semibold`}>{verTodo ? "Mostrar solo lo nuevo" : `Mostrar todo (${delEstado.length})`}</button>}
                {(signos.orden === "invertido" || signos.elegido) && <button type="button" disabled={guardando} onClick={() => releer(signos.orden === "normal")} className={`${ENLACE} text-muted-foreground`}>¿Compras y pagos al revés?</button>}
              </div>
            )}
            <DialogFooter className="flex-row flex-wrap items-center gap-2 border-t border-border pt-4 max-sm:[&>button]:flex-1 max-sm:[&>button]:px-3">
              <p aria-live="polite" className="basis-full text-sm tabular-nums sm:flex-1 sm:basis-auto">
                {total.ingresos.length + total.devueltos.length === 0 ? <strong className="font-semibold">{formatMoney(sumar(total.gastos))}</strong> : (
                  <span className="flex flex-wrap gap-x-3">
                    {([["Gastos", total.gastos], ["Ingresos", total.ingresos], ["Le devolvieron", total.devueltos]] as const).filter(([, l]) => l.length).map(([nombre, l]) => <span key={nombre}>{nombre} <strong className="font-semibold whitespace-nowrap">{formatMoney(sumar(l))}</strong></span>)}
                  </span>
                )}{" "}
                <span className="text-muted-foreground">en {elegidas.length} de {filas.length}{viendo && `, sumando los ${periodos.length} estados`}</span>
              </p>
              <Button type="button" variant="outline" className="h-11 px-5" disabled={guardando} onClick={() => { setFilas(null); setAsignada(null); setDuda(""); }}>Otro archivo</Button>
              <Button type="button" className="h-11 px-5" disabled={guardando || !elegidas.length || sinAnio?.mes === ""} onClick={() => void guardar(elegidas)}>
                {guardando && <Loader2 className="animate-spin" />} {elegidas.some((f) => f.corrige) ? "Guardar cambios" : elegidas.some((f) => f.recibido) ? "Registrar" : "Registrar gastos"}
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
