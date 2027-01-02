/* Lo que se debe de una tarjeta: el proximo pago y sus compras en cuotas. */
import { useState, type CSSProperties, type FormEvent } from "react";
import { type Adelanto, clavePago, conBilleteras, inicioPagos, parseDate, porPagar, toDateInputValue, type CierreLeido, type CuotaTarjeta, type PeriodoPago } from "@cf/shared";
import { BellRing, ChevronDown, CircleCheck, Loader2, ReceiptText, Trash2 } from "lucide-react";
import { motion } from "motion/react";
import { Link } from "react-router";
import { toast } from "sonner";

import { CampoMonto } from "@/components/campo-monto";
import { Estado } from "@/components/comun";
import { IconoCategoria } from "@/components/icono-categoria";
import { MiniTarjeta } from "@/components/tarjetas/cara";
import { ElegirTarjeta } from "@/components/tarjetas/elegir-tarjeta";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { colorTarjeta, nombreTarjeta } from "@/lib/bancos";
import { apiRequest } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { confirmar } from "@/lib/confirmar";
import { mensajeError, useBuzon, useRefrescar, useTarjetas, useTransacciones } from "@/lib/data";
import { formatMoney, nombreComercio } from "@/lib/format";
import type { Tarjeta, Transaccion } from "@/lib/types";
import { useCierres, usePagosHechos } from "@/lib/conciliacion";
import { useUI } from "@/lib/ui-store";

/** Cuantos dias antes avisa: los mismos de calcularAvisos */
const DIAS_AVISO = [7, 3, 1, 0];
const dia = (f: Date) => f.toLocaleDateString("es-PE", { day: "numeric", month: "short" }).replace(".", "");

/** Lo que falta del proximo pago; `pagos` es lo anotado o detectado. */
function estadoPago(t: Tarjeta, movimientos: Transaccion[], pagos: Record<string, number>, cierres?: CierreLeido[]) {
  const hoy = new Date();
  const r = porPagar(t, movimientos, hoy, cierres, (vence) => pagos[clavePago(t.Id, vence)]);
  if (!r) return null;
  const { proximo: p } = r;
  const indicado = pagos[clavePago(t.Id, p.vence)];
  const pagado = indicado ?? p.pagado;
  const falta = Math.max(0, Math.round((p.total - pagado) * 100) / 100);
  const listo = !falta && (indicado != null || p.total > 0 || p.delBanco);
  const faltan = Math.round((p.vence.getTime() - new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate()).getTime()) / 86_400_000);
  return { ...r, t, pagado, falta, listo, faltan, /** El periodo cerro sin consumos registrados */ sinDatos: !p.abierto && p.consumos === 0 && !p.delBanco && !listo };
}
type EstadoDePago = NonNullable<ReturnType<typeof estadoPago>>;

/** El proximo pago de cada tarjeta de credito, primero el que vence antes. null mientras cargan los movimientos. */
export function usePagos(tarjetas: Tarjeta[]) {
  const { data: movimientos } = useTransacciones();
  const pagos = usePagosHechos();
  const estados = useCierres();
  if (!movimientos) return null;
  return tarjetas.map((t) => estadoPago(t, conBilleteras(t.Id, tarjetas, movimientos), pagos, estados[t.Id]?.cierres)).filter((e) => e !== null).sort((a, b) => a.faltan - b.faltan);
}

/** Las compras en cuotas de esa tarjeta que avanzaron por un pago adelantado. */
export function useAdelantadas(id: number) {
  const { data: tarjetas } = useTarjetas();
  return usePagos(tarjetas ?? [])?.find((e) => e.t.Id === id)?.adelantadas;
}

function Plazo({ e: { listo, faltan } }: { e: EstadoDePago }) {
  if (listo) return <Estado tono="bien"><CircleCheck aria-hidden="true" /> Pagada</Estado>;
  return <Estado tono={faltan <= 3 ? "mal" : "neutro"}>{faltan === 0 ? "Vence hoy" : faltan === 1 ? "Vence mañana" : `Faltan ${faltan} días`}</Estado>;
}
const cifra = (e: EstadoDePago) => (!e.falta && e.sinDatos ? "Por confirmar" : formatMoney(e.falta));

/** Inicio: cuanto dejar separado y para que tarjeta. Cada una abre su detalle en el Wallet. */
export function ProximosPagos({ tarjetas }: { tarjetas: Tarjeta[] }) {
  const lista = usePagos(tarjetas);
  if (!lista?.length) return null;
  return (
    <section aria-labelledby="proximos-pagos" className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4">
      <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-1">
        <div>
          <h2 id="proximos-pagos" className="text-sm font-semibold">Próximos pagos</h2>
          <p className="t-nota text-muted-foreground">Deje separado este monto para sus tarjetas</p>
        </div>
        <p className="t-titulo tabular-nums">{formatMoney(lista.reduce((s, e) => s + e.falta, 0))}</p>
      </div>
      <ul className="grid grid-cols-1 gap-2 max-sm:gap-0 max-sm:divide-y max-sm:divide-border lg:grid-cols-2 2xl:grid-cols-3">
        {lista.map((e) => (
          <li key={e.t.Id}>
            <Link to={`/tarjetas?tarjeta=${e.t.Id}`} className="flex h-full items-center gap-3 rounded-xl border border-border p-3 max-sm:rounded-lg max-sm:border-0 max-sm:px-0 max-sm:py-2.5 outline-none transition-colors hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring">
              <MiniTarjeta t={e.t} />
              <span className="flex min-w-0 flex-1 flex-col gap-1">
                <span className="flex items-baseline justify-between gap-2 text-sm">
                  <span className="truncate font-medium">{nombreTarjeta(e.t)}</span>
                  <span className="shrink-0 font-semibold tabular-nums">{cifra(e)}</span>
                </span>
                <span className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-xs text-muted-foreground">
                  <span>Hasta el {dia(e.proximo.vence)}{e.cuotas.length > 0 && <span className="max-sm:hidden">{` · ${e.cuotas.length} compra${e.cuotas.length === 1 ? "" : "s"} en cuotas`}</span>}</span>
                  <Plazo e={e} />
                </span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function PagoTarjeta({ t, tarjetas }: { t: Tarjeta; tarjetas: Tarjeta[] }) {
  const lista = usePagos(tarjetas);
  const [abierto, setAbierto] = useState(false);
  if (!lista || t.Tipo !== "C") return null;

  const e = lista.find((x) => x.t.Id === t.Id);
  if (!e) return (
    <Card role="region" aria-label="Por pagar" className="p-5">
      <p className="text-sm text-muted-foreground">Complete su día de corte y de pago con Editar para saber cuánto debe y recibir avisos.</p>
    </Card>
  );
  const { proximo: p, siguiente, pagado, falta, listo, sinDatos, tarde } = e;
  const aviso = DIAS_AVISO.find((d) => d < e.faltan);
  const porCargar = p.cuotas.reduce((s, c) => s + c.Monto, 0);
  const debe = lista.map((x) => x.falta).filter((v) => v > 0);

  return (
    <Card role="region" aria-label="Por pagar" className="grid grid-cols-1 gap-x-10 gap-y-5 p-5 xl:p-6 2xl:grid-cols-2">
      <div className="flex min-w-0 flex-col gap-3">
        <div className="flex items-center justify-between gap-3">
          <p className="text-base">Pague hasta el <strong className="font-semibold">{dia(p.vence)}</strong></p>
          <Plazo e={e} />
        </div>
        <p className={`text-4xl font-semibold tracking-tight tabular-nums ${listo ? "text-positivo" : ""}`}>{cifra(e)}</p>
        {sinDatos && <p className="text-sm font-medium">Falta importar el estado que cerró el {dia(p.cierre)} para saber el monto real.</p>}
        {abierto ? <FormularioPago t={t} p={p} falta={falta} cuentas={tarjetas.filter((c) => c.Tipo === "D")} onCerrar={() => setAbierto(false)} /> : (
          <Button variant="outline" className="mt-1 h-11 w-full" onClick={() => setAbierto(true)}><CircleCheck /> {pagado || listo ? "Anotar otro pago" : "Ya pagué"}</Button>
        )}
        <PagosAnotados t={t} p={p} tarjetas={tarjetas} />
        {!listo && aviso !== undefined && <p className="flex gap-1.5 text-xs text-muted-foreground"><BellRing className="mt-0.5 size-3 shrink-0" aria-hidden="true" /> Próximo aviso: {dia(new Date(p.vence.getFullYear(), p.vence.getMonth(), p.vence.getDate() - aviso))}</p>}
      </div>
      <div className="flex min-w-0 flex-col border-t border-border 2xl:border-t-0 2xl:border-l 2xl:pl-10">
      <dl className="flex flex-col divide-y divide-border text-sm tabular-nums *:flex *:items-baseline *:justify-between *:gap-4 *:py-2.5 [&_dd]:shrink-0 [&_dd]:font-semibold [&_dt]:text-muted-foreground">
        <div><dt>{p.delBanco ? `Total de su estado al ${dia(p.cierre)}` : `Consumos del ${dia(p.desde)} al ${dia(p.cierre)}${p.abierto ? ", aún abierto" : ""}`}</dt><dd>{formatMoney(p.consumos)}</dd></div>
        {porCargar > 0 && <div><dt>Cuotas que faltan cargar</dt><dd>{formatMoney(porCargar)}</dd></div>}
        {pagado > 0 && <div><dt>Ya pagó</dt><dd className="text-positivo">-{formatMoney(pagado)}</dd></div>}
        {debe.length > 1 && <div><dt>Debe entre todas sus tarjetas</dt><dd>{formatMoney(debe.reduce((s, v) => s + v, 0))}</dd></div>}
      </dl>
      {siguiente && siguiente.total > 0 && <PagoSiguiente key={t.Id} t={t} e={e} s={siguiente} />}
      </div>
    </Card>
  );
}

/** Lo que ya se junta para el pago que sigue. El detalle se abre en su ventana, por grupos: uno abierto a la vez. */
function PagoSiguiente({ t, e, s }: { t: Tarjeta; e: EstadoDePago; s: PeriodoPago }) {
  const [abierto, setAbierto] = useState<string | null>(null);
  const { tarde, detalle, proximo: p } = e;
  const filas = (lista: Transaccion[]) => [...lista].sort((a, b) => b.Fecha.localeCompare(a.Fecha))
    .map((m) => ({ id: String(m.Id), original: m.Descripcion ?? "", nombre: nombreComercio(m.Descripcion || m.categoria?.Nombre || "Gasto"), nota: dia(parseDate(m.Fecha)), monto: m.Monto, categoria: m.categoria, cuota: "" }));
  const grupos = [
    { clave: "tarde", nombre: `Aún no cobradas al ${dia(p.cierre)}`, monto: tarde, tono: "bg-(--tarjeta)", filas: filas(detalle.tarde) },
    { clave: "nuevas", nombre: `Compras desde el ${dia(s.desde)}`, monto: detalle.nuevas.reduce((x, m) => x + m.Monto, 0), tono: "bg-(--tarjeta)/60", filas: filas(detalle.nuevas) },
    { clave: "cuotas", nombre: "Cuotas que le tocan", monto: s.cuotas.reduce((x, c) => x + c.Monto, 0), tono: "bg-(--tarjeta)/30", filas: s.cuotas.map((c, i) => ({ id: `c${i}`, original: c.nombre, nombre: nombreComercio(c.nombre), nota: `Cuota ${c.cuota.replace("/", " de ")}`, monto: c.Monto, categoria: undefined, cuota: c.cuota })) },
  ].filter((g) => g.monto > 0);
  return (
    <section aria-label={`Pago del ${dia(s.vence)}`} className="flex flex-col gap-3 border-t border-border pt-2.5 text-sm tabular-nums">
      <p className="flex items-baseline justify-between gap-4">
        <span className="min-w-0 text-muted-foreground">Va para el pago del {dia(s.vence)}{tarde > 0 && <span className="block text-xs">Incluye {formatMoney(tarde)} que su banco aún no cobraba al {dia(p.cierre)}</span>}</span>
        <span className="shrink-0 font-semibold">{formatMoney(s.total)}</span>
      </p>
      <Dialog onOpenChange={(a) => a && setAbierto(grupos[0]?.clave ?? null)}>
        <DialogTrigger asChild><Button variant="outline" className="h-11 w-full"><ReceiptText /> Ver detalle</Button></DialogTrigger>
        {/* Solo se lee: un toque afuera tambien la cierra. En el celular sube desde abajo */}
        <DialogContent onInteractOutside={undefined} style={{ "--tarjeta-base": colorTarjeta(t) } as CSSProperties}
          className="color-tarjeta max-h-[min(88dvh,44rem)] grid-rows-[auto_minmax(0,1fr)] gap-0 overflow-hidden p-0 tabular-nums max-sm:top-auto max-sm:bottom-0 max-sm:max-w-full max-sm:translate-y-0 max-sm:rounded-b-none sm:max-w-md">
          <div className="flex flex-col gap-5 px-5 pt-5 pb-4 sm:px-6 sm:pt-6">
            <DialogHeader className="gap-1 pr-10">
              <DialogTitle>Pago del {dia(s.vence)}</DialogTitle>
              <DialogDescription>{nombreTarjeta(t)}</DialogDescription>
              <p className="mt-2 text-4xl font-semibold tracking-tight">{formatMoney(s.total)}</p>
            </DialogHeader>
            <div aria-hidden="true" className="flex h-2 gap-1">
              {grupos.map((g) => <span key={g.clave} className={`rounded-full ${g.tono}`} style={{ flexGrow: g.monto, flexBasis: 0, minWidth: 8 }} />)}
            </div>
          </div>
          <div className="overflow-y-auto overscroll-contain border-t border-border pb-[max(0.5rem,env(safe-area-inset-bottom))] [scrollbar-color:var(--border)_transparent] [scrollbar-width:thin]">
            {grupos.map((g) => {
              const ve = abierto === g.clave;
              return (
                <div key={g.clave} className="border-b border-border last:border-b-0">
                  <button type="button" aria-expanded={ve} onClick={() => setAbierto(ve ? null : g.clave)}
                    className="sticky top-0 z-10 flex min-h-16 w-full cursor-pointer items-center gap-3 bg-popover px-5 text-left outline-none transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset sm:px-6">
                    <span aria-hidden="true" className={`size-2.5 shrink-0 rounded-full ${g.tono}`} />
                    <span className="min-w-0 flex-1">
                      <span className="block font-semibold">{g.nombre}</span>
                      {g.filas.length > 0 && <span className="block text-xs text-muted-foreground">{g.filas.length} {g.filas.length === 1 ? "compra" : "compras"}</span>}
                    </span>
                    <span className="shrink-0 font-semibold">{formatMoney(g.monto)}</span>
                    <ChevronDown aria-hidden="true" className={`size-4 shrink-0 text-muted-foreground transition-transform duration-200 ${ve ? "rotate-180" : ""}`} />
                  </button>
                  {ve && (g.filas.length ? (
                    <motion.ul aria-label={g.nombre} initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.18 }} className="px-5 pb-3 sm:px-6">
                      {g.filas.map((f) => (
                        <li key={f.id} className="flex items-center gap-3 py-2">
                          {f.cuota ? <span aria-hidden="true" className="flex size-10 shrink-0 items-center justify-center rounded-full bg-(--tarjeta)/15 text-xs font-semibold">{f.cuota.split("/").map(Number).join("/")}</span>
                            : <IconoCategoria categoria={f.categoria} className="size-10 rounded-full" />}
                          <span className="min-w-0 flex-1"><span className="block truncate" title={f.original}>{f.nombre}</span><span className="block text-xs text-muted-foreground">{f.nota}</span></span>
                          <span className="shrink-0 font-medium">{formatMoney(f.monto)}</span>
                        </li>
                      ))}
                    </motion.ul>
                  ) : <p className="px-5 pb-4 text-xs text-muted-foreground sm:px-6">Es la diferencia con el estado de su banco: no se puede saber qué compras son.</p>)}
                </div>
              );
            })}
          </div>
        </DialogContent>
      </Dialog>
    </section>
  );
}

function FormularioPago({ t, p, falta, cuentas, onCerrar }: { t: Tarjeta; p: PeriodoPago; falta: number; cuentas: Tarjeta[]; onCerrar: () => void }) {
  const token = useAuth((s) => s.token);
  const refrescar = useRefrescar();
  const hoy = toDateInputValue(new Date());
  const desde = toDateInputValue(inicioPagos(p));
  const [monto, setMonto] = useState(falta > 0 ? falta.toFixed(2) : "");
  const [fecha, setFecha] = useState(hoy);
  const [cuenta, setCuenta] = useState(cuentas[0] ? String(cuentas[0].Id) : "");
  const [guardando, setGuardando] = useState(false);

  async function guardar(ev: FormEvent) {
    ev.preventDefault();
    const Monto = Math.round(Number(monto) * 100) / 100;
    setGuardando(true);
    try {
      const anotar = (Otro?: true) => apiRequest<{ Repetido?: { Fecha: string; DelBanco: boolean } }>("/buzon/pagos", { method: "POST", token, body: { TarjetaId: t.Id, CuentaId: cuenta ? Number(cuenta) : null, Fecha: fecha, Monto, Otro } });
      const { Repetido: r } = await anotar();
      if (r) {
        const otro = await confirmar("Ese pago ya está anotado", `${formatMoney(Monto)} del ${dia(parseDate(r.Fecha))}${r.DelBanco ? ", lo avisó su banco" : ""}. Si es el mismo, no hace falta repetirlo.`, "Es otro pago");
        if (!otro) { await refrescar("buzon"); onCerrar(); return; }
        await anotar(true);
      }
      await refrescar("buzon");
      toast.success("Pago anotado", { description: `${nombreTarjeta(t)} · ${formatMoney(Monto)}. No cuenta como un gasto más.` });
      onCerrar();
    } catch (e) {
      toast.error(mensajeError(e, "No se pudo anotar el pago"));
      setGuardando(false);
    }
  }

  return (
    <form onSubmit={(ev) => void guardar(ev)} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="pago-monto">¿Cuánto pagó?</Label>
        <CampoMonto id="pago-monto" autoFocus required value={monto} onChange={(ev) => setMonto(ev.target.value)} className="h-11 rounded-lg text-base md:text-base" />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="pago-dia">¿Qué día?</Label>
        {/* Un pago anterior ya esta descontado, o es de otro vencimiento */}
        <Input id="pago-dia" type="date" required min={desde <= hoy ? desde : undefined} max={hoy} value={fecha} onChange={(ev) => setFecha(ev.target.value)} className="h-11 bg-card" />
      </div>
      <div className="flex flex-col gap-1.5 sm:col-span-2">
        <Label htmlFor="pago-cuenta">¿De qué cuenta salió?</Label>
        <ElegirTarjeta id="pago-cuenta" tarjetas={cuentas} valor={cuenta} alElegir={setCuenta} otras={[{ valor: "", nombre: "Otra cuenta o efectivo" }]} />
      </div>
      <div className="flex gap-3 sm:col-span-2">
        <Button type="button" variant="outline" className="h-11 flex-1" onClick={onCerrar}>Cancelar</Button>
        <Button type="submit" className="h-11 flex-1" disabled={guardando}>{guardando && <Loader2 className="animate-spin" />} Guardar</Button>
      </div>
    </form>
  );
}

/** Lo que la persona anoto para este vencimiento, por si se equivoco. Lo que dijo el banco no se quita desde aqui. */
function PagosAnotados({ t, p, tarjetas }: { t: Tarjeta; p: PeriodoPago; tarjetas: Tarjeta[] }) {
  const token = useAuth((s) => s.token);
  const refrescar = useRefrescar();
  const { data } = useBuzon();
  const clave = clavePago(t.Id, p.vence);
  const local = useUI((s) => s.pagosTarjeta[clave]);
  const quitarLocal = useUI((s) => s.quitarPagoTarjeta);
  const desde = inicioPagos(p);
  const suyos = (data?.Pagos ?? []).filter((x) => x.TarjetaId === t.Id && parseDate(x.Fecha) >= desde && parseDate(x.Fecha) <= p.vence);

  async function quitar(monto: number, cuando: string, borrar: () => Promise<unknown> | void) {
    if (!(await confirmar("¿Quitar este pago?", `${formatMoney(monto)}${cuando}. Volverá a sumar en lo que debe de la tarjeta.`, "Quitar"))) return;
    try {
      await borrar();
      toast.success("Pago quitado", { description: formatMoney(monto) });
    } catch (e) {
      toast.error(mensajeError(e, "No se pudo quitar"));
    }
  }

  const filas = suyos.map((x) => {
    const cuenta = tarjetas.find((c) => c.Id === x.CuentaId);
    return { clave: String(x.Id), monto: x.Monto, texto: `Pagó el ${dia(parseDate(x.Fecha))}${cuenta ? ` con ${nombreTarjeta(cuenta)}` : ""}`,
      borrar: () => quitar(x.Monto, ` del ${dia(parseDate(x.Fecha))}`, async () => { await apiRequest(`/buzon/pagos/${x.Id}`, { method: "DELETE", token }); await refrescar("buzon"); }) };
  });
  if (local) filas.push({ clave: "local", monto: local, texto: "Pago anotado solo en este equipo", borrar: () => quitar(local, "", () => quitarLocal(clave)) });
  if (!filas.length) return null;
  return (
    <ul aria-label="Pagos que anotó" className="divide-y divide-border text-sm">
      {filas.map((f) => (
        <li key={f.clave} className="flex items-center gap-2 py-1">
          <span className="min-w-0 flex-1 text-muted-foreground">{f.texto}</span>
          <span className="shrink-0 font-semibold tabular-nums">{formatMoney(f.monto)}</span>
          <Button type="button" variant="ghost" size="icon" className="size-11 shrink-0" aria-label={`Quitar el pago de ${formatMoney(f.monto)}`} onClick={() => void f.borrar()}><Trash2 /></Button>
        </li>
      ))}
    </ul>
  );
}

/** Una barra por mes, con su monto en soles enteros; el exacto sale al pasar el mouse. Tocar una elige ese mes. */
export function BarrasMes({ meses, resaltado, elegido, onElegir }: {
  meses: { mes: Date; total: number; detalle?: string }[]; /** Indice del mes que se paga o corre ahora */ resaltado: number;
  /** Indice del mes que toco la persona */ elegido: number | null; onElegir: (i: number | null) => void;
}) {
  const mayor = Math.max(...meses.map((m) => m.total), 1);
  const fuerte = elegido ?? resaltado;
  return (
    <ol className="flex min-h-36 flex-1 gap-1 sm:gap-3">
      {meses.map(({ mes, total, detalle }, i) => (
        <li key={mes.getTime()} className="flex min-w-0 flex-1 text-xs tabular-nums">
          <button type="button" title={detalle ?? formatMoney(total)} aria-pressed={i === elegido} onClick={() => onElegir(i === elegido ? null : i)}
            className="group flex min-w-0 flex-1 cursor-pointer flex-col items-center gap-1.5 rounded-lg pt-1 outline-none transition-colors hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring">
            <span className="flex w-full flex-1 flex-col items-center justify-end gap-1">
              <span className={`${meses.length > 6 ? "max-[399px]:text-[10px] max-[399px]:tracking-tight" : ""} ${i === fuerte ? "font-semibold" : "text-muted-foreground"}`}>{Math.round(total).toLocaleString("es-PE")}</span>
              <span className="relative block min-h-0 w-full max-w-14" style={{ height: `${(Math.max(0, total) / mayor) * 80}%` }}>
                <motion.span initial={{ scaleY: 0 }} animate={{ scaleY: 1 }} transition={{ duration: 0.35, delay: i * 0.04 }} className={`absolute inset-0 origin-bottom rounded-t-md transition-colors duration-200 ${i === fuerte ? "bg-(--tarjeta)" : "bg-(--tarjeta)/35 group-hover:bg-(--tarjeta)/60"}`} />
              </span>
            </span>
            <span className={`w-full border-t border-border pt-1.5 pb-1 text-center ${i === fuerte ? "font-semibold" : "text-muted-foreground"}`}>{mes.toLocaleDateString("es-PE", { month: "short" }).replace(".", "")}</span>
          </button>
        </li>
      ))}
    </ol>
  );
}

const RADIO = 23;
function Anillo({ n, de }: { n: number; de: number }) {
  return (
    <span aria-hidden="true" className="relative grid size-14 shrink-0 place-items-center">
      <svg viewBox="0 0 56 56" className="absolute inset-0 -rotate-90" fill="none" strokeWidth="5">
        <circle cx="28" cy="28" r={RADIO} className="stroke-foreground/10" />
        <motion.circle cx="28" cy="28" r={RADIO} strokeLinecap="round" className="stroke-(--tarjeta)" initial={{ pathLength: 0 }} animate={{ pathLength: n / de }} transition={{ duration: 0.5 }} />
      </svg>
      <span className="text-xs font-semibold tabular-nums">{n}/{de}</span>
    </span>
  );
}

/**
 * Compras en cuotas del proximo pago, o las que tocaron en el mes elegido en el grafico.
 * `pagadas`: este pago ya esta cubierto y el que sigue vence ese dia. Se muestran las cuotas que vienen y las compras que termino de pagar.
 */
export function Cuotas({ lista: todas, mes, pagadas, adelanto }: { lista: (Omit<CuotaTarjeta, "termina"> & { termina?: Date })[]; /** "noviembre" */ mes?: string; pagadas?: Date; adelanto?: Adelanto }) {
  const terminadas = pagadas ? todas.filter((c) => c.quedan === 0) : [];
  const lista = pagadas ? todas.filter((c) => c.quedan > 0).map((c) => ({ ...c, n: c.n + 1, quedan: c.quedan - 1, resta: Math.round((c.resta - c.Monto) * 100) / 100 })) : todas;
  return (
    <Card role="region" aria-label="Compras en cuotas" className="min-w-0 gap-4 p-5 xl:p-6">
      <p className="flex flex-wrap items-baseline justify-between gap-x-3">
        <span className="text-base font-semibold">Compras en cuotas</span>
        <span className="text-sm text-muted-foreground tabular-nums">{formatMoney(lista.reduce((t, c) => t + c.Monto, 0))} en {mes ?? (pagadas ? `el pago del ${dia(pagadas)}` : "este pago")}</span>
      </p>
      {todas.length === 0 && <p className="py-8 text-center text-sm text-muted-foreground">No hay cuotas registradas en ese mes.</p>}
      <ul className="flex flex-1 flex-col divide-y divide-border">
        {lista.map((c) => (
          <li key={`${c.nombre}|${c.de}|${c.Monto}`} className="flex max-h-36 flex-1 items-center gap-4 py-3">
            <Anillo n={c.n} de={c.de} />
            <div className="min-w-0 flex-1 text-xs text-muted-foreground tabular-nums">
              <p className="flex items-baseline justify-between gap-3 text-sm text-foreground">
                <span className="min-w-0 truncate font-medium" title={c.nombre}>{c.nombre}</span>
                <span className="shrink-0 font-semibold">{formatMoney(c.Monto)}</span>
              </p>
              <p className="mt-0.5">Cuota {c.n} de {c.de}{c.quedan === 0 && <span className="font-medium text-foreground"> · Es la última</span>}</p>
              {c.nombre === adelanto?.a?.nombre && c.de === adelanto.a.de && c.Monto === adelanto.a.Monto && <p><span className="font-medium text-positivo">Adelantó {formatMoney(adelanto.Monto)}</span> · Monto aproximado hasta su próximo estado</p>}
              {c.quedan > 0 && <p>{c.quedan === 1 ? "Queda 1 más" : `Quedan ${c.quedan} más`}: {formatMoney(c.resta)}{c.termina && `, hasta ${c.termina.toLocaleDateString("es-PE", { month: "short", year: "numeric" })}`}</p>}
            </div>
          </li>
        ))}
        {terminadas.map((c) => (
          <li key={`${c.nombre}|${c.de}|${c.Monto}`} className="flex max-h-36 flex-1 items-center gap-4 py-3">
            <span aria-hidden="true" className="grid size-14 shrink-0 place-items-center"><CircleCheck className="size-8 text-positivo" /></span>
            <div className="min-w-0 flex-1 text-xs text-muted-foreground tabular-nums">
              <p className="flex items-center justify-between gap-3 text-sm text-foreground">
                <span className="min-w-0 truncate font-medium" title={c.nombre}>{c.nombre}</span>
                <Estado tono="bien">Terminada</Estado>
              </p>
              <p className="mt-0.5">Pagó las {c.de} cuotas. Ya no la paga el {dia(pagadas!)}.</p>
            </div>
          </li>
        ))}
      </ul>
    </Card>
  );
}
