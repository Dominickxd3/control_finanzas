import { useEffect, useMemo, useState, type CSSProperties, type FormEvent } from "react";
import { boletaSchema, claveMes, leerBoleta, sueldoNeto, totalDescuentos, type BoletaInput, type Linea } from "@cf/shared";
import { CircleCheck, FileText, FileUp, Loader2, Pencil, Plus, Trash2, TrendingDown, TrendingUp, WalletCards } from "lucide-react";
import { toast } from "sonner";

import { CampoMonto } from "@/components/campo-monto";
import { Encabezado } from "@/components/comun";
import { aDescuentos, aFilas, FilasDescuentos, type FilaDescuento } from "@/components/descuentos";
import { PlanDialog } from "@/components/plan-mensual";
import { SubirPdf } from "@/components/subir-pdf";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { apiRequest } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { avisarRecuperado, useBorrador, useReabrir } from "@/lib/borrador";
import { confirmar } from "@/lib/confirmar";
import { mensajeError, useBoletas, usePlanMensual, useRefrescar, useTransacciones } from "@/lib/data";
import { formatDate, formatMoney, parseDate, toDateInputValue } from "@/lib/format";
import type { Boleta, PlanMensual } from "@/lib/types";
import { validar } from "@/lib/validar";

/* PAGINA: MIS BOLETAS - mes a mes, cuanto le descuentan y cuanto recibe. */

const nombreMes = (mes: string) => {
  const [a, m] = mes.split("-").map(Number);
  const s = new Date(a, m - 1, 1).toLocaleDateString("es-PE", { month: "long", year: "numeric" });
  return s.charAt(0).toUpperCase() + s.slice(1);
};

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

/** Hoy o, si el mes ya paso, su ultimo dia. */
function fechaPago(mes: string): string {
  const [a, m] = mes.split("-").map(Number);
  const fin = new Date(a, m, 0);
  return toDateInputValue(fin < new Date() ? fin : new Date());
}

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

  useReabrir<Borrador>("boleta", !!consulta.data, (b) => { setBorrador(b); avisarRecuperado(); });

  function recibir(lineas: Linea[]) {
    const b = leerBoleta(lineas);
    if (b.Ingresos === null && !b.Descuentos.length) toast.warning("No se reconocieron los montos. Complételos a mano.");
    setSubir(false);
    setBorrador({ Mes: b.Mes ?? undefined, Ingresos: b.Ingresos ?? undefined, Descuentos: b.Descuentos, netoLeido: b.Neto });
  }

  async function eliminar(b: Boleta) {
    if (!(await confirmar("¿Eliminar boleta?", `Se quitará ${nombreMes(b.Mes)} de su historial${b.TransaccionId ? " y el ingreso que registró" : ""}. No se puede deshacer.`))) return;
    try {
      await apiRequest(`/boletas/${b.Mes}`, { method: "DELETE", token });
      toast.success("Boleta eliminada");
      await refrescar("boletas", "transacciones", "plan-mensual");
    } catch (e) {
      toast.error(mensajeError(e, "No se pudo eliminar"));
    }
  }

  const n = boletas.length;
  const promedio = (f: (b: Boleta) => number) => boletas.reduce((s, b) => s + f(b), 0) / n;

  return (
    <div className="flex flex-col gap-4">
      <Encabezado
        titulo="Mis boletas"
        detalle="Mes a mes, cuánto le descuentan y cuánto recibe."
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
      ) : n === 0 ? (
        <Card className="entra items-center gap-3 p-10 text-center text-muted-foreground">
          <FileText className="size-10" aria-hidden="true" />
          Aún no hay boletas. Suba el PDF y revise los montos antes de guardar.
        </Card>
      ) : (
        <>
          <dl aria-label="Promedio mensual" className="entra grid grid-cols-1 gap-4 rounded-xl border border-border bg-card p-5 text-sm sm:grid-cols-3 [&_dd]:text-xl [&_dd]:font-semibold [&_dd]:tabular-nums [&_dt]:text-muted-foreground">
            <div><dt>Neto promedio</dt><dd>{formatMoney(promedio((b) => b.Neto))}</dd></div>
            <div><dt>Descuento promedio</dt><dd className="text-destructive">{formatMoney(promedio((b) => b.Ingresos - b.Neto))}</dd></div>
            <div><dt>Meses guardados</dt><dd>{n}</dd></div>
          </dl>
          <ul className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2 2xl:grid-cols-3">
            {boletas.map((b, i) => {
              const anterior = boletas[i + 1];
              const ingreso = b.TransaccionId ? movimientos?.find((t) => t.Id === b.TransaccionId) : undefined;
              const cambio = anterior ? Math.round((b.Neto - anterior.Neto) * 100) / 100 : 0;
              return (
                <li key={b.Mes} style={{ "--i": i + 1 } as CSSProperties} className="entra flex min-w-0 flex-col gap-4 rounded-xl border border-border bg-card p-5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h2 className="text-sm font-medium text-muted-foreground">{nombreMes(b.Mes)}</h2>
                      <p className="text-2xl font-semibold tabular-nums">{formatMoney(b.Neto)}</p>
                      {cambio !== 0 && (
                        <p className={`flex items-center gap-1.5 text-xs tabular-nums ${cambio > 0 ? "text-positivo" : "text-destructive"}`}>
                          {cambio > 0 ? <TrendingUp className="size-3.5" aria-hidden="true" /> : <TrendingDown className="size-3.5" aria-hidden="true" />}
                          {formatMoney(Math.abs(cambio))} {cambio > 0 ? "más" : "menos"} que en {nombreMes(anterior.Mes).toLowerCase()}
                        </p>
                      )}
                    </div>
                    <span className="-mt-2 -mr-2 flex shrink-0">
                      <Button variant="ghost" size="icon" className="size-11" aria-label={`Editar ${nombreMes(b.Mes)}`} onClick={() => setBorrador(b)}><Pencil /></Button>
                      <Button variant="ghost" size="icon" className="size-11 text-destructive hover:text-destructive" aria-label={`Eliminar ${nombreMes(b.Mes)}`} onClick={() => void eliminar(b)}><Trash2 /></Button>
                    </span>
                  </div>
                  <dl className="flex flex-col gap-1.5 border-t border-border pt-3 text-sm tabular-nums [&>div]:flex [&>div]:justify-between [&>div]:gap-3">
                    <div><dt className="text-muted-foreground">Ingresos</dt><dd>{formatMoney(b.Ingresos)}</dd></div>
                    {b.Descuentos.map((d, k) => (
                      <div key={k}><dt className="min-w-0 truncate text-muted-foreground" title={d.Nombre}>{d.Nombre}</dt><dd className="shrink-0 text-destructive">-{formatMoney(d.Monto)}</dd></div>
                    ))}
                  </dl>
                  {ingreso ? (
                    <p className="flex items-center gap-2 text-sm font-medium text-positivo"><CircleCheck className="size-4 shrink-0" aria-hidden="true" /> Registrado como ingreso el {formatDate(ingreso.Fecha)}</p>
                  ) : b.Mes === mesActual && !b.TransaccionId && (
                    <Button className="h-11" onClick={() => setBorrador(b)}><Plus /> Registrar como ingreso</Button>
                  )}
                  {i === 0 && (
                    <Button variant="outline" className="h-11" disabled={!plan}
                      onClick={() => setPlanNuevo({ ...habitual(b), IngresoMes: null, Boleta: plan?.Boleta ?? null, Ingreso: b.Neto, Gasto: plan?.Gasto ?? null })}>
                      <WalletCards /> Usar también los próximos meses
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
        </>
      )}

      <Dialog open={subir} onOpenChange={setSubir}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Subir boleta</DialogTitle>
            <DialogDescription>Suba una boleta por vez. Podrá corregir los montos antes de guardar.</DialogDescription>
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
  const [mes, setMes] = useState("");
  const [ingresos, setIngresos] = useState("");
  const [filas, setFilas] = useState<FilaDescuento[]>([]);
  const [registrar, setRegistrar] = useState(false);
  const [fecha, setFecha] = useState("");
  const [guardando, setGuardando] = useState(false);
  const { data: movimientos } = useTransacciones();

  useEffect(() => {
    if (!borrador) return;
    setMes(borrador.Mes ?? "");
    setIngresos(borrador.Ingresos ? String(borrador.Ingresos) : "");
    setFilas(aFilas(borrador.Descuentos));
  }, [borrador]);

  // Al elegir el mes: si la boleta ya tiene su ingreso, lo mantiene; si no, lo propone solo
  // en el mes en curso y cuando no hay otro sueldo registrado, para no contarlo dos veces
  const enlazado = guardadas.find((b) => b.Mes === mes)?.TransaccionId ?? null;
  const propio = movimientos?.find((t) => t.Id === enlazado);
  const otro = movimientos?.find((t) => t.Id !== enlazado && t.categoria?.Nombre === "Sueldo" && t.categoria.Tipo === "I" && claveMes(parseDate(t.Fecha)) === mes);
  const propuesta = !!enlazado || (mes === claveMes(new Date()) && !!movimientos && !otro);
  const fechaInicial = propio ? toDateInputValue(propio.Fecha) : mes ? fechaPago(mes) : "";
  useEffect(() => {
    if (!borrador) return;
    setRegistrar(propuesta);
    setFecha(fechaInicial);
  }, [borrador, mes, propuesta, fechaInicial]);

  const neto = useMemo(() => sueldoNeto(Number(ingresos) || 0, aDescuentos(filas)), [ingresos, filas]);
  const leido = borrador?.netoLeido;
  const distinto = leido != null && Math.abs(leido - neto) > 0.009;
  const editando = !!borrador && guardadas.includes(borrador as Boleta);
  const reemplaza = guardadas.some((b) => b.Mes === mes) && !(editando && borrador?.Mes === mes);

  // Si al editar cambia el mes no se conserva: al volver no se sabria que boleta era
  const conservar = (ingresos || filas.length > 0) && !(editando && borrador?.Mes !== mes);
  useBorrador("boleta", !!borrador, conservar ? { Mes: mes, Ingresos: Number(ingresos) || undefined, Descuentos: aDescuentos(filas), netoLeido: leido } : null);

  async function guardar(e: FormEvent) {
    e.preventDefault();
    const datos = validar(boletaSchema, { Mes: mes, Ingresos: Number(ingresos), Descuentos: aDescuentos(filas), ...(registrar ? { FechaIngreso: fecha } : {}) });
    if (!datos) return;
    setGuardando(true);
    try {
      const { pendiente } = await apiRequest<{ pendiente?: string }>("/boletas", { method: "PUT", body: datos, token });
      // Si al editar cambio el mes, el anterior ya no corresponde
      if (editando && borrador?.Mes !== mes) await apiRequest(`/boletas/${borrador!.Mes}`, { method: "DELETE", token });
      if (pendiente) toast.warning(`Boleta guardada: "Le queda" ya usa ${formatMoney(neto)}. Para registrar también el ingreso, ejecute database/${pendiente}.`, { duration: 10000 });
      else toast.success(registrar ? `Boleta guardada y ${formatMoney(neto)} registrados como ingreso` : "Boleta guardada");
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
      <DialogContent className="max-h-dvh overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{editando ? "Editar boleta" : "Revise su boleta"}</DialogTitle>
          <DialogDescription>Compare los montos con su boleta antes de guardar.</DialogDescription>
        </DialogHeader>
        <form onSubmit={guardar} className="flex flex-col gap-5">
          <div className="flex flex-col gap-2">
            <Label htmlFor="boleta-mes" className="font-semibold">Mes</Label>
            <Input id="boleta-mes" type="month" required max={claveMes(new Date())} value={mes} onChange={(e) => setMes(e.target.value)} className="h-12" />
            {reemplaza && <p className="text-xs text-destructive">Ya guardó una boleta de este mes: se reemplazará.</p>}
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
            {otro && <p className="text-xs text-destructive">Ya tiene {formatMoney(otro.Monto)} como Sueldo en este mes{registrar ? ": se sumarían los dos" : ", por eso no se registra otra vez"}.</p>}
            {!registrar && enlazado && <p className="text-xs text-destructive">Se quitará el ingreso que registró esta boleta.</p>}
          </div>
          <DialogFooter className="gap-2 sm:gap-2">
            <Button type="button" variant="outline" className="h-12 flex-1" onClick={onCerrar}>Cancelar</Button>
            <Button type="submit" className="h-12 flex-1" disabled={guardando}>{guardando && <Loader2 className="animate-spin" />} Guardar</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
