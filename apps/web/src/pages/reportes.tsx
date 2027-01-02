import { useMemo, useState, type CSSProperties, type ReactNode } from "react";
import { esPagoTarjeta } from "@cf/shared";
import { CreditCard, FileSpreadsheet, FileText, Loader2, Tags, WalletCards, X, type LucideIcon } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { Link } from "react-router";
import { toast } from "sonner";

import { Encabezado, Segmentos } from "@/components/comun";
import { BarrasTiempo, CalendarioGastos, Cifra, Dona, porciento, tinte } from "@/components/reportes/graficos";
import { IconoCategoria } from "@/components/icono-categoria";
import { MiniTarjeta } from "@/components/tarjetas/cara";
import { FiltroMes } from "@/components/filtro-mes";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuth } from "@/lib/auth";
import { colorTarjeta, nombreTarjeta } from "@/lib/bancos";
import { mensajeError, useRefrescar, useTarjetas, useTransacciones } from "@/lib/data";
import { useFiltroMes } from "@/lib/filtro-mes";
import { exportarExcel, exportarPdf } from "@/lib/exportar";
import { formatDate, formatMoney, toDateInputValue } from "@/lib/format";
import { variacion } from "@/lib/periodo";
import { agrupar, armarReporte, periodoAnterior, porTiempo, type FilaReporte } from "@/lib/reporte";
import type { Categoria } from "@/lib/types";

/* PAGINA: REPORTES - ingresos y gastos de un periodo, para descargar en Excel o PDF. */

/** Primer y ultimo dia de "2026-12", o de todo el anio con "2026-" */
function limites(clave: string): [string, string] {
  const [a, m] = clave.split("-").map(Number);
  return [toDateInputValue(new Date(a, m ? m - 1 : 0, 1)), toDateInputValue(new Date(a, m || 12, 0))];
}

export default function ReportesPage() {
  const nombre = useAuth((s) => s.user?.nombre) ?? "";
  const { data: transacciones, error, isLoading } = useTransacciones();
  const refrescar = useRefrescar();
  const { data: tarjetas } = useTarjetas();
  const filtro = useFiltroMes(transacciones ?? []);
  /** null: el mes o el anio del filtro */
  const [rango, setRango] = useState<[string, string] | null>(null);
  const [desde, hasta] = rango ?? limites(filtro.clave);
  const [exportando, setExportando] = useState<"excel" | "pdf" | null>(null);
  const reporte = useMemo(() => armarReporte(transacciones ?? [], tarjetas ?? [], desde, hasta), [transacciones, tarjetas, desde, hasta]);
  const vacio = reporte.filas.length === 0;
  const previo = useMemo(() => armarReporte(transacciones ?? [], [], ...periodoAnterior(desde, hasta, toDateInputValue(new Date()))), [transacciones, desde, hasta]);

  // Tocar una categoria, un medio de pago o un dia filtra lo demas; cada grafico ignora su propio filtro para poder cambiarlo
  const [corte, setCorte] = useState<{ periodo: string } & Corte>({ periodo: "", ...SIN_CORTE });
  const { categoria, medio, tramo } = corte.periodo === desde + hasta ? corte : SIN_CORTE; // otro periodo empieza sin filtros
  const alternar = (campo: keyof Corte, valor: string | null) => {
    const base = { categoria, medio, tramo };
    setCorte({ periodo: desde + hasta, ...base, [campo]: base[campo] === valor ? null : valor });
  };
  const [foco, setFoco] = useState<string | null>(null);
  const vista = useMemo(() => {
    const gastos = reporte.filas.filter((f) => f.tipo === "Gasto");
    const con = (sin?: keyof Corte) => gastos.filter((f) =>
      (sin === "categoria" || !categoria || f.categoria === categoria) && (sin === "medio" || !medio || f.medio === medio) && (sin === "tramo" || !tramo || f.fecha.startsWith(tramo)));
    return {
      categorias: agrupar(con("categoria"), (f) => f.categoria), medios: agrupar(con("medio"), (f) => f.medio), tramos: porTiempo(con("tramo"), desde, hasta),
      lista: con().sort((a, b) => b.monto - a.monto),
    };
  }, [reporte, categoria, medio, tramo, desde, hasta]);
  const porNombre = useMemo(() => new Map((transacciones ?? []).flatMap((t): [string, Categoria][] => (t.categoria ? [[t.categoria.Nombre, t.categoria]] : []))), [transacciones]);
  const colores = useMemo(() => new Map([...porNombre].map(([n, c]) => [n, c.Color])), [porNombre]);
  const porMedio = useMemo(() => new Map((tarjetas ?? []).map((t) => [nombreTarjeta(t), t])), [tarjetas]);
  const totalCategorias = vista.categorias.reduce((s, g) => s + g.total, 0);
  const totalMedios = vista.medios.reduce((s, g) => s + g.total, 0);
  // Un pago de tarjeta no se clasifica: cancela compras que normalmente ya estan registradas
  const otros = reporte.filas.filter((f) => f.categoria === OTROS);
  const suma = (filas: FilaReporte[]) => filas.reduce((s, f) => s + f.monto, 0);
  const pagos = suma(otros.filter((f) => esPagoTarjeta(f.descripcion)));
  const sinClasificar = suma(otros) - pagos;
  const enOtros = { categoria: OTROS, clave: rango ? `${desde.slice(0, 4)}-` : filtro.clave };
  const sinGastos = vista.categorias.length === 0 && !categoria && !medio && !tramo;
  const porMes = vista.tramos[0]?.clave.length === 7;
  // Por dia hay pocos gastos y las barras quedan casi vacias: se ven mejor en un calendario
  const Tiempo = porMes ? BarrasTiempo : CalendarioGastos;
  const nombreTramo = vista.tramos.find((t) => t.clave === tramo)?.nombre;

  async function exportar(tipo: "excel" | "pdf") {
    setExportando(tipo);
    try {
      await (tipo === "excel" ? exportarExcel(reporte) : exportarPdf(reporte, nombre));
      toast.success("Reporte descargado");
    } catch (e) {
      toast.error(mensajeError(e, "No se pudo crear el archivo"));
    } finally {
      setExportando(null);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <Encabezado
        titulo="Reportes"
        detalle={isLoading ? "Cargando…" : error ? undefined : `${reporte.filas.length} movimiento${reporte.filas.length === 1 ? "" : "s"} en el periodo`}
        accion={
          <div data-guia="exportar" className="flex gap-2 max-sm:[&>button]:flex-1">
            <Button variant="outline" className="h-11 px-5" disabled={vacio || !!exportando} onClick={() => void exportar("excel")}>
              {exportando === "excel" ? <Loader2 className="animate-spin" /> : <FileSpreadsheet />} Excel
            </Button>
            <Button className="h-11 px-5" disabled={vacio || !!exportando} onClick={() => void exportar("pdf")}>
              {exportando === "pdf" ? <Loader2 className="animate-spin" /> : <FileText />} PDF
            </Button>
          </div>
        }
      />
      <div className="flex flex-col gap-3 sm:min-h-11 sm:flex-row sm:items-center sm:justify-between">
        <Segmentos
          etiqueta="Periodo"
          opciones={[{ valor: "mes", etiqueta: "Por mes" }, { valor: "fechas", etiqueta: "Fechas" }]}
          valor={rango ? "fechas" : "mes"}
          onChange={(p) => setRango(p === "fechas" ? [desde, hasta] : null)}
        />
        {!rango && <FiltroMes filtro={filtro} />}
      </div>
      {rango && (
        <div className="grid grid-cols-2 gap-3 sm:max-w-md">
          <div className="flex min-w-0 flex-col gap-1.5">
            <Label htmlFor="desde">Desde</Label>
            <Input id="desde" type="date" className="h-11" max={hasta} value={desde} onChange={(e) => e.target.value && setRango([e.target.value, hasta])} />
          </div>
          <div className="flex min-w-0 flex-col gap-1.5">
            <Label htmlFor="hasta">Hasta</Label>
            <Input id="hasta" type="date" className="h-11" min={desde} value={hasta} onChange={(e) => e.target.value && setRango([desde, e.target.value])} />
          </div>
        </div>
      )}

      {isLoading ? <Skeleton className="h-64 w-full rounded-xl" /> : error ? (
        <Card className="items-center gap-3 p-6 text-center">
          <p role="alert" className="text-destructive">{mensajeError(error, "Error al cargar los movimientos")}</p>
          <Button className="h-11 px-5" onClick={() => void refrescar("transacciones")}>Reintentar</Button>
        </Card>
      ) : vacio ? (
        <Card className="items-center p-10 text-center text-muted-foreground">No hay movimientos en estas fechas. Pruebe con otro periodo.</Card>
      ) : (
        <>
          <AnimatePresence initial={false}>
            {(categoria || medio || tramo) && (
              <motion.div key="filtros" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.2 }} className="overflow-hidden">
                <div role="group" aria-label="Filtros aplicados" className="flex flex-wrap items-center gap-2 p-0.5">
                  <span className="text-sm text-muted-foreground">Viendo solo</span>
                  {([["categoria", categoria, categoria], ["medio", medio, medio], ["tramo", tramo, nombreTramo]] as const).map(([campo, valor, texto]) => valor && (
                    <button key={campo} type="button" onClick={() => alternar(campo, valor)} aria-label={`Quitar ${texto}`}
                      className="flex h-11 items-center gap-2 rounded-full border border-foreground/25 bg-card px-4 text-sm font-semibold outline-none transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring">
                      {campo === "categoria" && <span className="size-2.5 rounded-full" style={{ backgroundColor: tinte(colores.get(valor)) }} />}
                      {texto} <X className="size-4" aria-hidden="true" />
                    </button>
                  ))}
                  <span className="text-xs text-muted-foreground">El Excel y el PDF incluyen todo el periodo.</span>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Jerarquia: cuanto gasto y cuando; con que y que le queda; en que */}
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
            <Card role="region" aria-label="Gastos del periodo" className="gap-6 overflow-visible p-5 xl:col-span-2 xl:p-6">
              <dl className="flex flex-col gap-1">
                <dt className="text-base font-semibold">Gastos del periodo</dt>
                <dd className="text-4xl font-semibold tracking-tight whitespace-nowrap tabular-nums"><Cifra valor={reporte.gastos} /></dd>
                <dd><Cambio valor={variacion(reporte.gastos, previo.gastos)} menosEsMejor /></dd>
              </dl>
              {sinGastos ? <p className="py-10 text-center text-muted-foreground">Sin gastos en el periodo.</p> : (
                <section className="flex flex-1 flex-col gap-4">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-4">
                    <h2 className="text-sm font-medium">{porMes ? "Gastos por mes" : "Gastos por día"}</h2>
                    <p className="text-xs text-muted-foreground">{porMes ? "Toque un mes para ver solo esos gastos" : "Toque un día para ver solo esos gastos"}</p>
                  </div>
                  <Tiempo key={desde + hasta} tramos={vista.tramos} colores={colores} elegido={tramo} onElegir={(v) => alternar("tramo", v)} />
                </section>
              )}
            </Card>

            <div className="flex min-w-0 flex-col gap-4 lg:max-xl:flex-row lg:max-xl:*:flex-1">
              <Card className="p-5 xl:p-6">
                <dl className="flex flex-col divide-y divide-border">
                  <Total titulo="Ingresos" valor={reporte.ingresos}><Cambio valor={variacion(reporte.ingresos, previo.ingresos)} /></Total>
                  <Total titulo="Balance" valor={reporte.balance}>{!reporte.ingresos ? "Sin ingresos registrados en el periodo" : `Gastó el ${porciento(reporte.gastos, reporte.ingresos)} de lo que recibió`}</Total>
                </dl>
              </Card>
              {!sinGastos && (
                <Panel className="xl:flex-1" titulo="Con qué pagó" nota="Toque uno para filtrar">
                  <ul className="-mx-2 flex flex-col gap-1">
                    {vista.medios.map((g) => {
                      const t = porMedio.get(g.nombre);
                      return (
                        <Opcion key={g.nombre} nombre={g.nombre} cuantos={g.cuantos} total={g.total} de={totalMedios} color="var(--tarjeta)" base={t ? colorTarjeta(t) : "#6B7280"} elegido={medio} onElegir={() => alternar("medio", g.nombre)}
                          icono={t ? <MiniTarjeta t={t} /> : <span aria-hidden="true" className="flex aspect-[1.586] w-14 shrink-0 items-center justify-center rounded-md bg-muted 2xl:w-20"><WalletCards className="size-5" /></span>} />
                      );
                    })}
                  </ul>
                </Panel>
              )}
            </div>

            {!sinGastos && (
              <>
                <Panel guia="categorias" className="xl:col-span-2" titulo="Gastos por categoría" nota="Toque una para filtrar">
                  <div className="flex flex-col gap-5 md:flex-row md:items-center">
                    <Dona grupos={vista.categorias} colores={colores} total={totalCategorias} elegido={categoria} foco={foco} onElegir={(v) => alternar("categoria", v)} onFoco={setFoco} />
                    <ul className="flex min-w-0 flex-1 flex-col gap-1">
                      {vista.categorias.map((g) => (
                        <Opcion key={g.nombre} nombre={g.nombre} cuantos={g.cuantos} total={g.total} de={totalCategorias} color={tinte(colores.get(g.nombre))} elegido={categoria} onElegir={() => alternar("categoria", g.nombre)} onFoco={setFoco}
                          icono={<IconoCategoria categoria={porNombre.get(g.nombre)} />} />
                      ))}
                    </ul>
                  </div>
                  {pagos > 0 && (
                    <Aviso Icono={CreditCard} titulo={`${formatMoney(pagos)} en pagos de tarjeta`} boton="Revisar pagos" destino={enOtros}
                      texto="No son compras nuevas. Si lo que pagó ya está registrado, elimínelos para no restarlo dos veces." />
                  )}
                  {sinClasificar / reporte.gastos >= 0.4 && (
                    <Aviso Icono={Tags} titulo={`${formatMoney(sinClasificar)} sin clasificar`} boton="Clasificar gastos" destino={enOtros}
                      texto="Están en «Otros gastos». Póngales una categoría y sabrá en qué los gastó." />
                  )}
                </Panel>
                <Mayores key={[desde, hasta, categoria, medio, tramo].join("|")} lista={vista.lista} porNombre={porNombre} />
              </>
            )}
          </div>
        </>
      )}
    </div>
  );
}

const OTROS = "Otros gastos";

function Aviso({ Icono, titulo, texto, boton, destino }: { Icono: LucideIcon; titulo: string; texto: string; boton: string; destino: { categoria: string; clave: string } }) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-3 border-t border-border pt-4">
      <Icono className="size-5 shrink-0 text-muted-foreground max-sm:hidden" aria-hidden="true" />
      <div className="min-w-48 flex-1">
        <p className="text-sm font-medium">{titulo}</p>
        <p className="text-sm text-muted-foreground">{texto}</p>
      </div>
      <Button asChild variant="outline" className="h-11 px-5 max-sm:w-full"><Link to="/transacciones" state={destino}>{boton}</Link></Button>
    </div>
  );
}

type Corte = { categoria: string | null; medio: string | null; tramo: string | null };
const SIN_CORTE: Corte = { categoria: null, medio: null, tramo: null };

/** Cuanto subio o bajo frente al periodo anterior; el color va solo en la flecha. */
function Cambio({ valor, menosEsMejor }: { valor: number | null; menosEsMejor?: boolean }) {
  const texto = valor == null ? "Sin periodo anterior para comparar" : valor === 0 ? "Igual que el periodo anterior" : `${Math.abs(valor)} % ${valor > 0 ? "más" : "menos"} que el periodo anterior`;
  return (
    <span className="text-sm text-muted-foreground tabular-nums">
      {!!valor && <span aria-hidden="true" className={(menosEsMejor ? valor < 0 : valor > 0) ? "text-positivo" : "text-destructive"}>{valor > 0 ? "▲" : "▼"} </span>}{texto}
    </span>
  );
}

function Total({ titulo, valor, children }: { titulo: string; valor: number; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1 py-4 first:pt-0 last:pb-0">
      <dt className="text-sm font-medium">{titulo}</dt>
      <dd className="text-2xl font-semibold whitespace-nowrap tabular-nums"><Cifra valor={valor} /></dd>
      <dd className="text-sm text-muted-foreground">{children}</dd>
    </div>
  );
}

function Panel({ titulo, nota, guia, className = "", children }: { titulo: string; /** Nombre para el recorrido */ guia?: string; nota?: string; className?: string; children: ReactNode }) {
  return (
    <Card data-guia={guia} className={`min-w-0 gap-4 overflow-visible p-5 xl:p-6 ${className}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4">
        <h2 className="text-base font-semibold">{titulo}</h2>
        {nota && <p className="text-xs text-muted-foreground">{nota}</p>}
      </div>
      {children}
    </Card>
  );
}

function Opcion({ nombre, cuantos, total, de, color, base, icono, elegido, onElegir, onFoco }: {
  nombre: string; cuantos: number; total: number; de: number; color: string; /** Color de la tarjeta, para usar var(--tarjeta) */ base?: string; icono: ReactNode; elegido: string | null; onElegir: () => void; onFoco?: (nombre: string | null) => void;
}) {
  return (
    <motion.li layout="position" transition={{ duration: 0.25 }} className={base && "color-tarjeta"} style={base ? { "--tarjeta-base": base } as CSSProperties : undefined}>
      <button type="button" aria-pressed={elegido === nombre} onClick={onElegir}
        onPointerEnter={() => onFoco?.(nombre)} onPointerLeave={() => onFoco?.(null)} onFocus={() => onFoco?.(nombre)} onBlur={() => onFoco?.(null)}
        className={`flex w-full items-center gap-3 rounded-xl p-2 text-left text-sm outline-none transition-[opacity,background-color] duration-200 hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring ${elegido === nombre ? "bg-muted ring-1 ring-foreground/25" : elegido ? "opacity-50 hover:opacity-100" : ""}`}>
        {icono}
        <span className="min-w-0 flex-1">
          <span className="flex justify-between gap-3">
            <span className="min-w-0 truncate font-medium" title={nombre}>{nombre} <span className="font-normal text-muted-foreground">({cuantos})</span></span>
            <span className="shrink-0 font-semibold tabular-nums">{formatMoney(total)}</span>
          </span>
          <span className="mt-1.5 flex items-center gap-2">
            <span aria-hidden="true" className="h-2 flex-1 overflow-hidden rounded-full bg-foreground/8">
              <motion.span initial={{ width: 0 }} animate={{ width: `${de > 0 ? Math.min(100, Math.max(0, (total / de) * 100)) : 0}%` }} transition={{ duration: 0.45, ease: "easeOut" }} className="block h-full min-w-1 rounded-full" style={{ backgroundColor: color }} />
            </span>
            <span className="w-10 shrink-0 text-right text-xs whitespace-nowrap text-muted-foreground tabular-nums">{porciento(total, de)}</span>
          </span>
        </span>
      </button>
    </motion.li>
  );
}

const PRIMEROS = 5;
/** Los gastos de lo que se esta viendo, del mayor al menor. */
function Mayores({ lista, porNombre }: { lista: FilaReporte[]; porNombre: Map<string, Categoria> }) {
  const [todos, setTodos] = useState(false);
  return (
    <Panel titulo="Mayores gastos" nota={`${lista.length} gasto${lista.length === 1 ? "" : "s"} · ${formatMoney(lista.reduce((s, f) => s + f.monto, 0))}`}>
      <ul className="divide-y divide-border">
        {(todos ? lista : lista.slice(0, PRIMEROS)).map((f, i) => (
          <motion.li key={i} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2, delay: Math.min(i % 50, 8) * 0.025 }} className="flex items-center gap-3 py-2.5">
            <IconoCategoria categoria={porNombre.get(f.categoria)} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">{f.descripcion || f.categoria}</p>
              <p className="truncate text-xs text-muted-foreground">{formatDate(f.fecha)} · {f.categoria} · {f.medio}</p>
            </div>
            <span className="shrink-0 text-sm font-semibold tabular-nums">{formatMoney(f.monto)}</span>
          </motion.li>
        ))}
      </ul>
      {lista.length > PRIMEROS && (
        <Button variant="outline" className="h-11 self-start px-5" onClick={() => setTodos(!todos)}>{todos ? "Ver menos" : `Ver los ${lista.length}`}</Button>
      )}
    </Panel>
  );
}
