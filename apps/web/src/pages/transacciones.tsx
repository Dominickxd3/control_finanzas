import { entra, esDevolucion } from "@cf/shared";
import { useEffect, useMemo, useState, type CSSProperties, type MouseEvent } from "react";
import { ArrowDownRight, ArrowRightLeft, ArrowUpRight, CreditCard, List, Pencil, Plus, ReceiptText, Trash2, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useLocation, useNavigate } from "react-router";
import { toast } from "sonner";

import { Encabezado, Estado, Segmentos } from "@/components/comun";
import { FiltroMes } from "@/components/filtro-mes";
import { IconoCategoria } from "@/components/icono-categoria";
import { PlanMes, ResumenPeriodo } from "@/components/plan-mes";
import { ClasificarGastos } from "@/components/transacciones/clasificar-gastos";
import { EliminarVarios } from "@/components/transacciones/eliminar-varios";
import { GastoPorTarjeta, SIN_TARJETA } from "@/components/transacciones/gasto-tarjeta";
import { TransaccionForm, type BorradorTransaccion } from "@/components/transacciones/transaccion-form";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useIsMobile } from "@/hooks/use-mobile";
import { apiRequest } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { INTERNOS, useMovimientosInternos } from "@/lib/conciliacion";
import { dibujoDe, sinClasificar, type Dibujo } from "@/lib/categorias";
import { confirmar } from "@/lib/confirmar";
import { mensajeError, useCategorias, useEnviosPropios, useRefrescar, useTarjetas, useTransacciones } from "@/lib/data";
import { nombreTarjeta } from "@/lib/bancos";
import { useReabrir } from "@/lib/borrador";
import { formatDate, formatHora, formatMoney } from "@/lib/format";
import { mesDe, useFiltroMes } from "@/lib/filtro-mes";
import type { Transaccion } from "@/lib/types";

/* ============================================================================
   PAGINA: TRANSACCIONES - CRUD contra /api/transacciones
   ----------------------------------------------------------------------------
   Escritorio: tabla compacta con encabezado fijo. Movil: cada fila es una tarjeta.
============================================================================ */

type Filtro = "TODAS" | "I" | "G";
/** `interno`: Wardadito, pago de tarjeta o envio a su propio nombre. Se ve en la lista, pero no suma en ingresos ni en gastos */
type Movimiento = Transaccion & { interno?: "entra" | "sale" | "pago" };
type FilaProps = { t: Movimiento; tarjeta?: string; dibujo?: Dibujo; indice: number; cuantas: number; onEditar: () => void; onMotivo: () => void; onEliminar: () => void };

export default function TransaccionesPage() {
  const { token } = useAuth();
  const movil = useIsMobile(1024); // en tablet, con el menu abierto, la tabla no cabe
  const qTx = useTransacciones();
  const qCat = useCategorias();
  const { data: tarjetas = [] } = useTarjetas();
  const navigate = useNavigate();
  /** Del Wallet llega la tarjeta; de Reportes, la categoria y el periodo que se estaban viendo */
  const entrada = useLocation().state as { tarjetaId?: number; categoria?: string; clave?: string; medio?: number } | null;
  const pagarCon = entrada?.tarjetaId;
  const [categoria, setCategoria] = useState(entrada?.categoria ?? null);
  const [medio, setMedio] = useState<number | null>(entrada?.medio ?? null);
  const refrescar = useRefrescar();
  const transacciones = useMemo(() => qTx.data ?? [], [qTx.data]);
  const [filtro, setFiltro] = useState<Filtro>("TODAS");
  const periodo = useFiltroMes(transacciones, entrada?.clave);
  const { anio, nombre: nombreMes, clave } = periodo;
  const delMes = useMemo(() => transacciones.filter((t) => mesDe(t).startsWith(clave)), [transacciones, clave]);
  const loading = qTx.isLoading || qCat.isLoading;
  const fallo = qTx.error ?? qCat.error;
  const cargar = () => refrescar("transacciones", "categorias");
  const [eliminarVarios, setEliminarVarios] = useState(false);
  const [dialog, setDialog] = useState<{ abierto: boolean; item: Transaccion | null; tarjetaId?: number; soloMotivo?: boolean }>({ abierto: false, item: null });

  // Viene de "Registrar gasto" en el Wallet: abre el formulario con esa tarjeta, una sola vez
  useEffect(() => {
    if (!pagarCon) return;
    setDialog({ abierto: true, item: null, tarjetaId: pagarCon });
    void navigate(".", { replace: true, state: null });
  }, [pagarCon, navigate]);
  useReabrir<BorradorTransaccion>("transaccion", !!qTx.data && !!qCat.data && !pagarCon, ({ id }) => {
    const item = [...transacciones, ...(propios ?? [])].find((t) => t.Id === id) ?? null;
    if (!id || item) setDialog((d) => (d.abierto ? d : { abierto: true, item }));
  });

  async function eliminar(item: Transaccion) {
    const nombre = item.Descripcion || item.categoria?.Nombre || "Movimiento";
    if (!(await confirmar("¿Eliminar movimiento?", `${nombre} · ${formatMoney(Math.abs(item.Monto))} · ${formatDate(item.Fecha)}. No se puede deshacer.`))) return;
    try {
      await apiRequest(`/transacciones/${item.Id}`, { method: "DELETE", token });
      toast.success("Transacción eliminada", { description: `${item.Descripcion || item.categoria?.Nombre || "Sin descripción"} · ${formatMoney(Math.abs(item.Monto))}` });
      await cargar();
    } catch (err) {
      toast.error(mensajeError(err, "No se pudo eliminar"));
    }
  }

  const conTarjeta = new Map(tarjetas.map((t) => [t.Id, nombreTarjeta(t)]));
  const delMedio = useMemo(
    () => (medio === null ? delMes : delMes.filter((t) => t.categoria?.Tipo === "G" && (tarjetas.some((x) => x.Id === t.TarjetaId) ? t.TarjetaId : SIN_TARJETA) === medio)),
    [delMes, medio, tarjetas],
  );
  const porClasificarDe = useMemo(() => {
    if (medio === null) return undefined;
    const t = tarjetas.find((x) => x.Id === medio);
    return { nombre: t ? nombreTarjeta(t) : "Sin tarjeta", Ids: new Set(transacciones.filter((x) => (tarjetas.some((y) => y.Id === x.TarjetaId) ? x.TarjetaId : SIN_TARJETA) === medio).map((x) => x.Id)) };
  }, [transacciones, medio, tarjetas]);
  const todosInternos = useMovimientosInternos();
  const propios = useEnviosPropios();
  const registrados = useMemo(() => [...transacciones, ...(propios ?? [])], [transacciones, propios]);
  const internos = useMemo(() => [...todosInternos.map((m, i): Movimiento => ({
    Id: -1 - i, UsuarioId: 0, CategoriaId: 0, Monto: m.monto, Fecha: m.fecha, Hora: m.hora, Descripcion: m.titulo, TarjetaId: m.cuentaId, categoria: m.categoria, interno: m.tipo === "saca" ? "entra" : m.tipo === "tarjeta" ? "pago" : "sale",
  })), ...(propios ?? []).map((m): Movimiento => ({ ...m, categoria: INTERNOS.propio.categoria, interno: "sale" }))].filter((m) => mesDe(m).startsWith(clave) && (medio === null || m.TarjetaId === medio)), [todosInternos, propios, clave, medio]);
  const contables = useMemo(
    () => delMedio.filter((t) => (filtro === "TODAS" || t.categoria?.Tipo === filtro) && (!categoria || t.categoria?.Nombre === categoria)),
    [delMedio, filtro, categoria],
  );
  const visibles = useMemo(
    (): Movimiento[] => [...(filtro !== "TODAS" || categoria ? [] : internos), ...contables].sort((a, b) => b.Fecha.slice(0, 10).localeCompare(a.Fecha.slice(0, 10)) || (b.Hora ?? "").localeCompare(a.Hora ?? "")),
    [contables, internos, filtro, categoria],
  );
  const total = useMemo(
    () => contables.reduce((acc, t) => acc + (t.categoria?.Tipo === "I" ? t.Monto : -t.Monto), 0),
    [contables],
  );
  const cuantas = (tipo: "I" | "G") => delMedio.filter((t) => t.categoria?.Tipo === tipo).length;

  const acciones = (t: Movimiento, indice: number) => ({
    t,
    tarjeta: conTarjeta.get(t.TarjetaId ?? 0),
    dibujo: t.interno ? undefined : dibujoDe(t, tarjetas),
    indice,
    cuantas: visibles.length,
    onEditar: () => setDialog({ abierto: true, item: propios?.find((x) => x.Id === t.Id) ?? t }), // con su categoria real
    onMotivo: () => setDialog({ abierto: true, item: t, soloMotivo: true }),
    onEliminar: () => void eliminar(t),
  });

  return (
    <div className="flex flex-col gap-4">
      <Encabezado
        ancha
        titulo="Transacciones"
        detalle={loading ? "Cargando…" : !fallo && (
          <>
            {visibles.length} movimiento{visibles.length === 1 ? "" : "s"} ·{" "}
            <span className={`font-medium ${total >= 0 ? "text-positivo" : "text-destructive"}`}>{formatMoney(total)}</span>
          </>
        )}
        accion={
          <div className="flex gap-2 max-sm:flex-col-reverse">
            <Button variant="outline" className="h-11 px-5" disabled={loading || !!fallo} onClick={() => setEliminarVarios(true)}>
              <Trash2 /> Eliminar varios
            </Button>
            <Button className="h-11 px-5" onClick={() => setDialog({ abierto: true, item: null })}>
              <Plus /> Nueva transacción
            </Button>
          </div>
        }
      />

      {!loading && !fallo && (periodo.esActual
        ? <PlanMes transacciones={transacciones} />
        : <ResumenPeriodo key={clave} transacciones={delMes} titulo={nombreMes || `Todo ${anio}`} />)}

      {!loading && !fallo && (
        <GastoPorTarjeta transacciones={delMes} tarjetas={tarjetas} elegida={medio} onElegir={(id) => { setMedio(id); if (id !== null) setFiltro("TODAS"); }} />
      )}

      {!loading && !fallo && <ClasificarGastos transacciones={transacciones} categorias={qCat.data ?? []} tarjetas={tarjetas} solo={porClasificarDe} />}

      <div className="flex flex-wrap items-center justify-between gap-3 max-sm:*:w-full">
      <Segmentos
        etiqueta="Tipo"
        opciones={[
          { valor: "TODAS", etiqueta: `Todas (${delMedio.length + internos.length})`, icono: List },
          { valor: "I", etiqueta: `Ingresos (${cuantas("I")})`, icono: ArrowUpRight },
          { valor: "G", etiqueta: `Gastos (${cuantas("G")})`, icono: ArrowDownRight },
        ]}
        valor={filtro}
        onChange={setFiltro}
      />
        <FiltroMes filtro={periodo} />
      </div>
      {(categoria || medio !== null) && (
        <div role="group" aria-label="Filtros aplicados" className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          Viendo solo
          {categoria && <Button variant="outline" className="h-11 px-4" aria-label={`Quitar ${categoria}`} onClick={() => setCategoria(null)}>{categoria} <X /></Button>}
          {medio !== null && <Button variant="outline" className="h-11 px-4" aria-label={`Quitar ${conTarjeta.get(medio) ?? "Sin tarjeta"}`} onClick={() => setMedio(null)}>{conTarjeta.get(medio) ?? "Sin tarjeta"} <X /></Button>}
        </div>
      )}

      {loading ? (
        <div className="space-y-2">
          {[1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-14 w-full rounded-xl" />)}
        </div>
      ) : fallo ? (
        <Card className="items-center p-6 text-center">
          <p className="text-destructive">{mensajeError(fallo, "Error al cargar transacciones")}</p>
          <Button onClick={() => void cargar()} className="h-11 px-5">Reintentar</Button>
        </Card>
      ) : visibles.length === 0 ? (
        <Card className="entra items-center gap-3 p-10 text-center text-muted-foreground">
          <ReceiptText className="size-10" aria-hidden="true" />
          No hay transacciones en {nombreMes.toLowerCase() || anio}.
        </Card>
      ) : movil ? (
        <ul data-guia="lista" key={filtro + clave} className="flex flex-col gap-2">
          <AnimatePresence>
            {visibles.map((t, i) => <FilaMovil key={t.Id} {...acciones(t, i)} />)}
          </AnimatePresence>
        </ul>
      ) : (
        <div data-guia="lista" className="rounded-xl border border-border bg-card">
          <table className="w-full table-fixed text-sm">
            <thead className="sticky top-0 z-10">
              <tr className="text-left text-xs [&>th]:h-10 [&>th]:border-b [&>th]:border-border [&>th]:bg-muted [&>th]:px-4 [&>th]:font-semibold">
                <th className="w-32 rounded-tl-xl">Fecha</th>
                <th>Descripción</th>
                <th className="hidden w-48 2xl:table-cell">Categoría</th>
                <th className="hidden w-44 2xl:table-cell">Tipo</th>
                <th className="w-40 text-right!">Importe</th>
                <th className="w-28 rounded-tr-xl"><span className="sr-only">Acciones</span></th>
              </tr>
            </thead>
            <tbody key={filtro + clave} className="divide-y divide-border">
              <AnimatePresence>
                {visibles.map((t, i) => <Fila key={t.Id} {...acciones(t, i)} />)}
              </AnimatePresence>
            </tbody>
          </table>
        </div>
      )}

      <EliminarVarios open={eliminarVarios} onOpenChange={setEliminarVarios} movimientos={registrados} tarjetas={tarjetas} tarjetaInicial={medio} mesInicial={periodo.mes ? clave : ""} token={token ?? ""} />
      <TransaccionForm
        open={dialog.abierto}
        onOpenChange={(abierto) => setDialog((d) => ({ ...d, abierto }))}
        categorias={qCat.data ?? []}
        tarjetas={tarjetas}
        tarjetaInicial={dialog.tarjetaId}
        transaccion={dialog.item}
        soloMotivo={dialog.soloMotivo}
        token={token ?? ""}
        onSaved={() => void cargar()}
      />
    </div>
  );
}

/* Entran una tras otra; al eliminar, la fila se desvanece y las demas suben.
   Con listas largas no se mueven las demas: medirlas todas haria lenta la pantalla. */
const movimiento = ({ indice, cuantas }: FilaProps) => ({
  layout: cuantas <= 100 && ("position" as const),
  layoutDependency: cuantas,
  exit: { opacity: 0, x: -16 },
  transition: { duration: 0.2 },
  style: { "--i": indice } as CSSProperties,
});

/** Solo dice a quien se pago: falta en que */
const sinMotivo = (t: Movimiento) => !t.interno && !!t.Descripcion && !t.Motivo && sinClasificar(t.categoria);

/** El icono de la categoria. Si falta el motivo lleva un aviso amarillo y, al tocarlo, lo pide. */
function Icono({ t, dibujo, onMotivo }: Pick<FilaProps, "t" | "dibujo" | "onMotivo">) {
  if (!sinMotivo(t)) return <IconoCategoria categoria={t.categoria} dibujo={dibujo} />;
  return (
    <button type="button" onClick={onMotivo} title="Poner motivo del gasto" aria-label={`Poner motivo del gasto a ${t.Descripcion}`} className="relative -m-1 shrink-0 rounded-xl p-1 outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring">
      <IconoCategoria categoria={t.categoria} dibujo={dibujo} />
      <span aria-hidden="true" className="absolute top-0 right-0 flex size-4 items-center justify-center rounded-full bg-amber-400 text-[11px] leading-none font-bold text-black ring-2 ring-card">!</span>
    </button>
  );
}

/** Toda la fila abre el motivo; el lapiz y eliminar siguen haciendo lo suyo. Con teclado se usa el boton del icono. */
const alTocar = ({ t, onMotivo }: FilaProps) => (sinMotivo(t) ? { onClick: (e: MouseEvent) => { if (!(e.target as Element).closest("button")) onMotivo(); } } : {});

function Fila(props: FilaProps) {
  const { t, tarjeta } = props;
  const fijo = !!(t.Hora || t.Motivo); // lo que se lee antes de la categoria, tambien en pantallas anchas
  const categoria = t.categoria?.Nombre ?? "Sin categoría";
  return (
    <motion.tr {...movimiento(props)} {...alTocar(props)} className={`entra h-14 transition-colors hover:bg-muted/60 [&>td]:px-4 ${sinMotivo(t) ? "cursor-pointer" : ""}`}>
      <td className="whitespace-nowrap text-muted-foreground tabular-nums">{formatDate(t.Fecha)}</td>
      <td>
        <div className="flex items-center gap-3 py-2">
          <Icono {...props} />
          <div className="min-w-0">
            <p className="line-clamp-3 font-medium wrap-break-word" title={t.Descripcion ?? undefined}>
              {t.Descripcion || <span className="font-normal text-muted-foreground">Sin descripción</span>}
            </p>
            <p className={`text-xs text-muted-foreground ${t.Motivo ? "line-clamp-3 wrap-break-word" : "truncate"} ${tarjeta || fijo ? "" : "2xl:hidden"}`}>
              {t.Hora && <span className="whitespace-nowrap">{formatHora(t.Hora)}</span>}{t.Hora && t.Motivo && " · "}{t.Motivo}<span className="2xl:hidden">{fijo && " · "}{categoria}</span>{tarjeta && <span className={fijo ? "" : "2xl:hidden"}> · </span>}{tarjeta}
            </p>
          </div>
        </div>
      </td>
      <td className="hidden truncate 2xl:table-cell" title={categoria}>{categoria}</td>
      <td className="hidden 2xl:table-cell"><Tipo t={t} /></td>
      <td className="text-right"><Importe t={t} /></td>
      <td className="px-2!"><Botones {...props} /></td>
    </motion.tr>
  );
}

function FilaMovil(props: FilaProps) {
  const { t, tarjeta } = props;
  return (
    <motion.li {...movimiento(props)} {...alTocar(props)} className={`entra rounded-xl border border-border bg-card py-2 pr-2 pl-3 ${sinMotivo(t) ? "cursor-pointer" : ""}`}>
      <div className="flex items-center gap-3 pt-1 pr-2">
        <Icono {...props} />
        <p className="line-clamp-4 min-w-0 flex-1 text-sm font-medium wrap-break-word">{t.Descripcion || t.categoria?.Nombre || "Sin descripción"}</p>
        <Importe t={t} />
      </div>
      <div className="flex items-center justify-between gap-2">
        <p className="ml-12 line-clamp-6 min-w-0 text-xs wrap-break-word text-muted-foreground">
          {t.Motivo && `${t.Motivo} · `}{t.categoria?.Nombre ?? "Sin categoría"} · <span className="whitespace-nowrap">{formatDate(t.Fecha)}{t.Hora && ","}</span>{t.Hora && <> <span className="whitespace-nowrap">{formatHora(t.Hora)}</span></>}{tarjeta && ` · ${tarjeta}`}
        </p>
        <Botones {...props} />
      </div>
    </motion.li>
  );
}

function Tipo({ t }: { t: Movimiento }) {
  return t.interno === "pago" ? (
    <Estado tono="mal"><CreditCard aria-hidden="true" /> Pago de tarjeta</Estado>
  ) : t.interno ? (
    <Estado tono="neutro"><ArrowRightLeft aria-hidden="true" /> Traslado</Estado>
  ) : esDevolucion(t) ? (
    <Estado tono="bien"><ArrowUpRight aria-hidden="true" /> Devolución</Estado>
  ) : t.categoria?.Tipo === "I" ? (
    <Estado tono="bien"><ArrowUpRight aria-hidden="true" /> Ingreso</Estado>
  ) : (
    <Estado tono="mal"><ArrowDownRight aria-hidden="true" /> Gasto</Estado>
  );
}

function Importe({ t }: { t: Movimiento }) {
  const ingreso = t.interno ? t.interno === "entra" : entra(t);
  return (
    <span className={`shrink-0 text-sm font-semibold whitespace-nowrap tabular-nums ${t.interno && t.interno !== "pago" ? "" : ingreso ? "text-positivo" : "text-destructive"}`}>
      {ingreso ? "+" : "-"}{formatMoney(Math.abs(t.Monto))}
    </span>
  );
}

function Botones({ t, onEditar, onEliminar }: Pick<FilaProps, "t" | "onEditar" | "onEliminar">) {
  if (t.Id < 0) return <span className="h-11" />; // lo dice el banco: no se edita
  return (
    <span className="flex shrink-0 justify-end">
      <Button variant="ghost" size="icon" className="size-11" aria-label={`Editar ${t.categoria?.Nombre}`} onClick={onEditar}>
        <Pencil />
      </Button>
      <Button variant="ghost" size="icon" className="size-11 text-destructive hover:text-destructive" aria-label={`Eliminar ${t.categoria?.Nombre}`} onClick={onEliminar}>
        <Trash2 />
      </Button>
    </span>
  );
}
