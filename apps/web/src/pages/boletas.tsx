import { useEffect, useMemo, useState, type FormEvent } from "react";
import { boletaSchema, claveMes, leerBoleta, sueldoNeto, totalDescuentos, type BoletaInput, type Linea, type TipoBoleta } from "@cf/shared";
import { FileText, FileUp, Loader2, Pencil, Plus, WalletCards } from "lucide-react";
import { toast } from "sonner";

import { DetalleBoleta, FilaBoleta } from "@/components/boletas/fila";
import { ResumenAnual } from "@/components/boletas/resumen";
import { CampoMonto } from "@/components/campo-monto";
import { Encabezado, Segmentos } from "@/components/comun";
import { aDescuentos, aFilas, FilasDescuentos, type FilaDescuento } from "@/components/descuentos";
import { PlanDialog } from "@/components/plan-mensual";
import { SubirPdf } from "@/components/subir-pdf";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { useIsMobile } from "@/hooks/use-mobile";
import { apiRequest } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { claveBoleta, nombreBoleta, tipoDe, TIPOS } from "@/lib/boletas";
import { avisarRecuperado, useBorrador, useReabrir } from "@/lib/borrador";
import { confirmar } from "@/lib/confirmar";
import { mensajeError, useBoletas, usePlanMensual, useRefrescar, useTransacciones } from "@/lib/data";
import { formatDate, formatMoney, parseDate, toDateInputValue } from "@/lib/format";
import type { Boleta, PlanMensual } from "@/lib/types";
import { validar } from "@/lib/validar";

/* PAGINA: MIS BOLETAS - mes a mes, cuanto le descuentan y cuanto recibe. */

/** Lo que se repite cada mes: sin la canasta (entra y sale por el mismo monto) y con las partes de la AFP juntas. */
function habitual(b: Boleta) {
  const canasta = b.Descuentos.filter((d) => /canasta/i.test(d.Nombre));
  const resto = b.Descuentos.filter((d) => !canasta.includes(d));
  const afp = resto.filter((d) => /^AFP\b/i.test(d.Nombre));
  return {
    Sueldo: sueldoNeto(b.Ingresos, canasta),
    Descuentos: [...(afp.length ? [{ Nombre: "AFP", Monto: totalDescuentos(afp) }] : []), ...resto.filter((d) => !afp.includes(d))],
  };
}

/** Hoy o, si el mes ya paso, su ultimo dia. La gratificacion y la CTS se pagan hasta el 15. */
function fechaPago(mes: string, tipo: TipoBoleta): string {
  const [a, m] = mes.split("-").map(Number);
  const fin = tipo === "M" ? new Date(a, m, 0) : new Date(a, m - 1, 15);
  return toDateInputValue(fin < new Date() ? fin : new Date());
}

/** La del sueldo no lleva tipo */
const rutaDe = (b: { Tipo?: TipoBoleta; Mes: string }) => `/boletas/${b.Mes}${tipoDe(b) === "M" ? "" : `?tipo=${b.Tipo}`}`;

type Borrador = Partial<BoletaInput> & { netoLeido?: number | null };

export default function BoletasPage() {
  const token = useAuth((s) => s.token);
  const refrescar = useRefrescar();
  const consulta = useBoletas();
  const { data: plan } = usePlanMensual();
  const boletas = consulta.data ?? [];
  const { data: movimientos } = useTransacciones();
  const mesActual = claveMes(new Date());
  const [subir, setSubir] = useState(false);
  const [borrador, setBorrador] = useState<Borrador | null>(null);
  const [planNuevo, setPlanNuevo] = useState<PlanMensual | null>(null);

  const anios = [...new Set(boletas.map((b) => b.Mes.slice(0, 4)))].sort().reverse();
  const [anioElegido, setAnio] = useState("");
  const anio = anios.includes(anioElegido) ? anioElegido : (anios[0] ?? "");
  const delAnio = boletas.filter((b) => b.Mes.startsWith(anio));
  const sueldos = boletas.filter((b) => tipoDe(b) === "M");
  // undefined: aun no toco ninguna, se ve la mas reciente
  const [tocada, setTocada] = useState<string | null>();
  const angosta = useIsMobile(1024);
  // Al costado siempre se ve una; en la lista angosta se pueden cerrar todas
  const elegida = delAnio.find((b) => claveBoleta(b) === tocada) ?? (tocada === undefined || !angosta ? delAnio[0] : undefined);
  const abierta = elegida ? claveBoleta(elegida) : null;

  function ver(clave: string) {
    setTocada(clave);
    if (angosta) requestAnimationFrame(() => document.getElementById(`boleta-${clave}`)?.scrollIntoView({ block: "nearest", behavior: "smooth" }));
  }

  useReabrir<Borrador>("boleta", !!consulta.data, (b) => { setBorrador(b); avisarRecuperado(); });

  function recibir(lineas: Linea[]) {
    const b = leerBoleta(lineas);
    if (b.Ingresos === null && !b.Descuentos.length) toast.warning("No se reconocieron los montos. Complételos a mano.");
    setSubir(false);
    setBorrador({ Tipo: b.Tipo, Mes: b.Mes ?? undefined, Ingresos: b.Ingresos ?? undefined, Descuentos: b.Descuentos, netoLeido: b.Neto });
  }

  async function eliminar(b: Boleta) {
    if (!(await confirmar("¿Eliminar boleta?", `Se quitará ${nombreBoleta(b)} de su historial${b.TransaccionId ? " y el ingreso que registró" : ""}. No se puede deshacer.`))) return;
    try {
      await apiRequest(rutaDe(b), { method: "DELETE", token });
      toast.success("Boleta eliminada", { description: nombreBoleta(b) });
      await refrescar("boletas", "transacciones", "plan-mensual");
    } catch (e) {
      toast.error(mensajeError(e, "No se pudo eliminar"));
    }
  }

  const detalle = (b: Boleta, conTitulo = false) => {
    const ingreso = b.TransaccionId ? movimientos?.find((t) => t.Id === b.TransaccionId) : undefined;
    return (
      <DetalleBoleta b={b} conTitulo={conTitulo} anterior={tipoDe(b) === "M" ? sueldos[sueldos.indexOf(b) + 1] : undefined} ingreso={ingreso} onEditar={() => setBorrador(b)} onEliminar={() => void eliminar(b)}>
        {!b.TransaccionId && b.Mes === mesActual && tipoDe(b) !== "C" && (
          <Button className="h-11" onClick={() => setBorrador(b)}><Plus /> Registrar como ingreso</Button>
        )}
        {b === sueldos[0] && (
          <Button variant="outline" className="h-11" disabled={!plan}
            onClick={() => setPlanNuevo({ ...habitual(b), IngresoMes: null, Boleta: plan?.Boleta ?? null, Ingreso: b.Neto, Gasto: plan?.Gasto ?? null })}>
            <WalletCards /> Usar también los próximos meses
          </Button>
        )}
      </DetalleBoleta>
    );
  };

  return (
    <div className="flex flex-col gap-4">
      <Encabezado
        ancha
        titulo="Mis boletas"
        detalle="Sueldo, gratificación y CTS: cuánto le descuentan y cuánto recibe."
        accion={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" className="h-11 px-5" onClick={() => setBorrador({})}><Pencil /> Escribir a mano</Button>
            <Button className="h-11 px-5" onClick={() => setSubir(true)}><FileUp /> Subir boleta</Button>
          </div>
        }
      />

      {consulta.isLoading ? (
        <Skeleton className="h-52 w-full rounded-xl" />
      ) : consulta.error ? (
        <Card className="items-center p-6 text-center">
          <p className="text-destructive">{mensajeError(consulta.error, "Error al cargar sus boletas")}</p>
          <Button className="h-11 px-5" onClick={() => void consulta.refetch()}>Reintentar</Button>
        </Card>
      ) : boletas.length === 0 ? (
        <Card className="entra items-center gap-3 p-10 text-center text-muted-foreground">
          <FileText className="size-10" aria-hidden="true" />
          Aún no hay boletas. Suba el PDF de su sueldo, gratificación o CTS y revise los montos antes de guardar.
        </Card>
      ) : (
        <>
          {anios.length > 1 && <Segmentos etiqueta="Año" className="self-start" opciones={anios.map((a) => ({ valor: a, etiqueta: a }))} valor={anio} onChange={(a) => { setAnio(a); setTocada(undefined); }} />}
          <div className="entra grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_22rem] xl:grid-cols-[minmax(0,1fr)_26rem]">
            <div className="flex min-w-0 flex-col gap-4">
              <ResumenAnual anio={anio} boletas={delAnio} abierta={abierta} onVer={ver} />
              <ul data-guia="boletas" aria-label={`Boletas de ${anio}`} className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
                {delAnio.map((b) => {
                  const clave = claveBoleta(b);
                  return <FilaBoleta key={clave} b={b} abierta={abierta === clave} alCostado={!angosta} onAbrir={() => setTocada(angosta && abierta === clave ? null : clave)}>{detalle(b)}</FilaBoleta>;
                })}
              </ul>
            </div>
            {!angosta && elegida && (
              <section aria-label={`Detalle de ${nombreBoleta(elegida)}`} className="sticky top-4 max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-xl border border-border bg-card p-5 xl:p-6">{detalle(elegida, true)}</section>
            )}
          </div>
        </>
      )}

      <Dialog open={subir} onOpenChange={setSubir}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Subir boleta</DialogTitle>
            <DialogDescription>Sueldo, gratificación o CTS de cualquier mes: se reconoce sola. Podrá corregirla antes de guardar.</DialogDescription>
          </DialogHeader>
          <SubirPdf onLineas={recibir} />
        </DialogContent>
      </Dialog>
      <BoletaDialog borrador={borrador} guardadas={boletas} onCerrar={() => setBorrador(null)} />
      <PlanDialog open={!!planNuevo} onOpenChange={(a) => !a && setPlanNuevo(null)} actual={planNuevo ?? undefined} />
    </div>
  );
}

function BoletaDialog({ borrador, guardadas, onCerrar }: { borrador: Borrador | null; guardadas: Boleta[]; onCerrar: () => void }) {
  const token = useAuth((s) => s.token);
  const refrescar = useRefrescar();
  const [tipo, setTipo] = useState<TipoBoleta>("M");
  const [mes, setMes] = useState("");
  const [ingresos, setIngresos] = useState("");
  const [filas, setFilas] = useState<FilaDescuento[]>([]);
  const [registrar, setRegistrar] = useState(false);
  const [fecha, setFecha] = useState("");
  const [guardando, setGuardando] = useState(false);
  const { data: movimientos } = useTransacciones();

  useEffect(() => {
    if (!borrador) return;
    setTipo(tipoDe(borrador));
    setMes(borrador.Mes ?? "");
    setIngresos(borrador.Ingresos ? String(borrador.Ingresos) : "");
    setFilas(aFilas(borrador.Descuentos));
  }, [borrador]);

  // Al elegir el mes: si la boleta ya tiene su ingreso, lo mantiene; si no, lo propone solo
  // en el mes en curso y cuando no hay otro sueldo registrado, para no contarlo dos veces
  const guardada = guardadas.find((b) => b.Mes === mes && tipoDe(b) === tipo);
  const enlazado = guardada?.TransaccionId ?? null;
  const propio = movimientos?.find((t) => t.Id === enlazado);
  const otro = movimientos?.find((t) => t.Id !== enlazado && t.categoria?.Nombre === TIPOS[tipo].categoria && t.categoria.Tipo === "I" && claveMes(parseDate(t.Fecha)) === mes);
  // La CTS queda en su cuenta CTS: solo se suma a lo disponible si la persona lo decide
  const propuesta = !!enlazado || (tipo !== "C" && mes === claveMes(new Date()) && !!movimientos && !otro);
  const fechaInicial = propio ? toDateInputValue(propio.Fecha) : mes ? fechaPago(mes, tipo) : "";
  useEffect(() => {
    if (!borrador) return;
    setRegistrar(propuesta);
    setFecha(fechaInicial);
  }, [borrador, mes, propuesta, fechaInicial]);

  const neto = useMemo(() => sueldoNeto(Number(ingresos) || 0, aDescuentos(filas)), [ingresos, filas]);
  const leido = borrador?.netoLeido;
  const distinto = leido != null && Math.abs(leido - neto) > 0.009;
  const editando = !!borrador && guardadas.includes(borrador as Boleta);
  const cambioClave = editando && claveBoleta(borrador as Boleta) !== claveBoleta({ Tipo: tipo, Mes: mes });
  const reemplaza = !!guardada && !(editando && !cambioClave);

  // Si al editar cambia el mes o el tipo no se conserva: al volver no se sabria que boleta era
  const conservar = (ingresos || filas.length > 0) && !cambioClave;
  useBorrador("boleta", !!borrador, conservar ? { Tipo: tipo, Mes: mes, Ingresos: Number(ingresos) || undefined, Descuentos: aDescuentos(filas), netoLeido: leido } : null);

  async function guardar(e: FormEvent) {
    e.preventDefault();
    const datos = validar(boletaSchema, { ...(tipo === "M" ? {} : { Tipo: tipo }), Mes: mes, Ingresos: Number(ingresos), Descuentos: aDescuentos(filas), ...(registrar ? { FechaIngreso: fecha } : {}) });
    if (!datos) return;
    setGuardando(true);
    try {
      const { pendiente } = await apiRequest<{ pendiente?: boolean }>("/boletas", { method: "PUT", body: datos, token });
      // Si al editar cambio el mes o el tipo, la anterior ya no corresponde
      if (cambioClave) await apiRequest(rutaDe(borrador as Boleta), { method: "DELETE", token });
      if (pendiente) toast.warning(`Boleta guardada: "Le queda" ya usa ${formatMoney(neto)}. El ingreso no se pudo registrar: anótelo en Transacciones.`, { duration: 10000 });
      else toast.success(registrar ? `Boleta guardada y ${formatMoney(neto)} registrados como ingreso` : "Boleta guardada", { description: nombreBoleta({ Tipo: tipo, Mes: mes }) });
      onCerrar();
    } catch (err) {
      toast.error(mensajeError(err, "No se pudo guardar"));
    } finally {
      await refrescar("boletas", "transacciones", "plan-mensual");
      setGuardando(false);
    }
  }

  return (
    <Dialog open={!!borrador} onOpenChange={(a) => !a && onCerrar()}>
      <DialogContent className="max-h-seguro overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{editando ? "Editar boleta" : "Revise su boleta"}</DialogTitle>
          <DialogDescription>Compare los montos con su boleta antes de guardar.</DialogDescription>
        </DialogHeader>
        <form onSubmit={guardar} className="flex flex-col gap-5">
          <Segmentos etiqueta="De qué es" opciones={(["M", "G", "C"] as const).map((t) => ({ valor: t, etiqueta: TIPOS[t].nombre }))} valor={tipo} onChange={setTipo} />
          <div className="flex flex-col gap-2">
            <Label htmlFor="boleta-mes" className="font-semibold">Mes</Label>
            <Input id="boleta-mes" type="month" required max={claveMes(new Date())} value={mes} onChange={(e) => setMes(e.target.value)} className="h-12" />
            {reemplaza && <p className="text-xs text-destructive">{tipo === "M" ? "Ya guardó una boleta de este mes" : `Ya guardó su ${TIPOS[tipo].nombre} de este mes`}: se reemplazará.</p>}
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="boleta-ingresos" className="font-semibold">Total de ingresos</Label>
            <CampoMonto id="boleta-ingresos" required value={ingresos} onChange={(e) => setIngresos(e.target.value)} />
          </div>
          <FilasDescuentos filas={filas} onChange={setFilas} maximo={15} nota="(lo que le restan a usted)" />
          <div aria-live="polite" className="border-y border-border py-3 text-sm">
            <p className="flex items-baseline justify-between gap-3"><span>Neto</span><strong className="text-lg font-semibold tabular-nums">{formatMoney(neto)}</strong></p>
            {distinto && <p className="mt-1 text-destructive">Su boleta dice {formatMoney(leido)}. Revise si falta o sobra algún monto.</p>}
          </div>
          <div className="flex flex-col gap-2">
            <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm font-medium">
              <input type="checkbox" checked={registrar} onChange={(e) => setRegistrar(e.target.checked)} className="size-5 shrink-0 accent-primary" />
              Registrar el neto como ingreso en Transacciones
            </label>
            {registrar && (
              <>
                <Label htmlFor="boleta-fecha">Fecha del depósito</Label>
                <Input id="boleta-fecha" type="date" required value={fecha} onChange={(e) => setFecha(e.target.value)} className="h-12" />
              </>
            )}
            {otro && <p className="text-xs text-destructive">Ya tiene {formatMoney(otro.Monto)} como {TIPOS[tipo].nombre} en este mes{registrar ? ": se sumarían los dos" : ", por eso no se registra otra vez"}.</p>}
            {tipo === "C" && !enlazado && <p className="text-xs text-muted-foreground">La CTS se deposita en su cuenta CTS. Márquelo solo si va a usar ese dinero.</p>}
            {!registrar && enlazado && <p className="text-xs text-destructive">Se quitará el ingreso que registró esta boleta.</p>}
          </div>
          <DialogFooter className="gap-2 sm:gap-2">
            <Button type="button" variant="outline" className="h-12 sm:flex-1" onClick={onCerrar}>Cancelar</Button>
            <Button type="submit" className="h-12 sm:flex-1" disabled={guardando}>{guardando && <Loader2 className="animate-spin" />} Guardar</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
