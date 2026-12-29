import { useMemo, useState } from "react";
import { FileSpreadsheet, FileText, Loader2 } from "lucide-react";
import { toast } from "sonner";

import { Encabezado, Segmentos } from "@/components/comun";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuth } from "@/lib/auth";
import { mensajeError, useTarjetas, useTransacciones } from "@/lib/data";
import { exportarExcel, exportarPdf } from "@/lib/exportar";
import { formatMoney, toDateInputValue } from "@/lib/format";
import { armarReporte, type Grupo } from "@/lib/reporte";

/* PAGINA: REPORTES - ingresos y gastos de un periodo, para descargar en Excel o PDF. */

type Periodo = "mes" | "anterior" | "anio" | "fechas";

function fechas(periodo: Exclude<Periodo, "fechas">): [string, string] {
  const [a, m] = [new Date().getFullYear(), new Date().getMonth()];
  const [desde, hasta] = periodo === "mes" ? [new Date(a, m, 1), new Date(a, m + 1, 0)]
    : periodo === "anterior" ? [new Date(a, m - 1, 1), new Date(a, m, 0)]
    : [new Date(a, 0, 1), new Date(a, 11, 31)];
  return [toDateInputValue(desde), toDateInputValue(hasta)];
}

export default function ReportesPage() {
  const nombre = useAuth((s) => s.user?.nombre) ?? "";
  const { data: transacciones, error, isLoading } = useTransacciones();
  const { data: tarjetas } = useTarjetas();
  const [periodo, setPeriodo] = useState<Periodo>("mes");
  const [[desde, hasta], setRango] = useState(() => fechas("mes"));
  const [exportando, setExportando] = useState<"excel" | "pdf" | null>(null);
  const reporte = useMemo(() => armarReporte(transacciones ?? [], tarjetas ?? [], desde, hasta), [transacciones, tarjetas, desde, hasta]);
  const vacio = reporte.filas.length === 0;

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
        detalle={isLoading ? "Cargando…" : `${reporte.filas.length} movimiento${reporte.filas.length === 1 ? "" : "s"} en el periodo`}
        accion={
          <div className="flex gap-2 max-sm:[&>button]:flex-1">
            <Button variant="outline" className="h-11 px-5" disabled={vacio || !!exportando} onClick={() => void exportar("excel")}>
              {exportando === "excel" ? <Loader2 className="animate-spin" /> : <FileSpreadsheet />} Excel
            </Button>
            <Button className="h-11 px-5" disabled={vacio || !!exportando} onClick={() => void exportar("pdf")}>
              {exportando === "pdf" ? <Loader2 className="animate-spin" /> : <FileText />} PDF
            </Button>
          </div>
        }
      />
      <Segmentos
        etiqueta="Periodo"
        className="sm:self-start"
        opciones={[{ valor: "mes", etiqueta: "Este mes" }, { valor: "anterior", etiqueta: "Anterior" }, { valor: "anio", etiqueta: "Este año" }, { valor: "fechas", etiqueta: "Fechas" }]}
        valor={periodo}
        onChange={(p) => { setPeriodo(p); if (p !== "fechas") setRango(fechas(p)); }}
      />
      {periodo === "fechas" && (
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
        <Card className="p-6 text-center text-destructive">{mensajeError(error, "Error al cargar los movimientos")}</Card>
      ) : vacio ? (
        <Card className="items-center p-10 text-center text-muted-foreground">No hay movimientos en estas fechas. Pruebe con otro periodo.</Card>
      ) : (
        <>
          <dl className="grid gap-px overflow-hidden rounded-xl border border-border bg-border sm:grid-cols-3">
            {([["Ingresos", reporte.ingresos, "text-positivo"], ["Gastos", reporte.gastos, "text-destructive"], ["Balance", reporte.balance, ""]] as const).map(([t, v, color]) => (
              <div key={t} className="flex items-baseline justify-between gap-2 bg-card p-4 sm:block">
                <dt className="text-sm text-muted-foreground">{t}</dt>
                <dd className={`text-xl font-semibold tabular-nums ${color}`}>{formatMoney(v)}</dd>
              </div>
            ))}
          </dl>
          <div className="grid items-start gap-4 lg:grid-cols-2">
            <Desglose titulo="Gastos por categoría" grupos={reporte.categorias} total={reporte.gastos} />
            <Desglose titulo="Gastos por medio de pago" grupos={reporte.medios} total={reporte.gastos} />
          </div>
        </>
      )}
    </div>
  );
}

function Desglose({ titulo, grupos, total }: { titulo: string; grupos: Grupo[]; total: number }) {
  return (
    <Card className="gap-3 p-5">
      <h2 className="text-base font-semibold">{titulo}</h2>
      {grupos.length === 0 && <p className="text-sm text-muted-foreground">Sin gastos en el periodo.</p>}
      <ul className="flex flex-col gap-3">
        {grupos.map((g) => (
          <li key={g.nombre} className="text-sm">
            <p className="flex justify-between gap-3">
              <span className="min-w-0 truncate" title={g.nombre}>{g.nombre} <span className="text-muted-foreground">({g.cuantos})</span></span>
              <span className="shrink-0 font-medium tabular-nums">{formatMoney(g.total)} · {Math.round((g.total / total) * 100)} %</span>
            </p>
            <span aria-hidden="true" className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-muted"><span className="block h-full rounded-full bg-primary" style={{ width: `${(g.total / total) * 100}%` }} /></span>
          </li>
        ))}
      </ul>
    </Card>
  );
}
