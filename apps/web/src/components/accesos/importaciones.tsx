import { useState } from "react";
import { CircleCheck, FileText, TriangleAlert } from "lucide-react";
import { MOTIVOS } from "@cf/shared";

import { cuando } from "@/components/accesos/piezas";
import { Plantillas } from "@/components/accesos/plantillas";
import { Segmentos } from "@/components/comun";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { mensajeError, useImportaciones, usePlantillas } from "@/lib/data";
import type { Importacion, Persona } from "@/lib/types";

/* Que tan bien se leen los archivos que sube la gente, y donde falla. Sin montos ni nada de lo que dicen. */

const PASO = 8;
const plural = (n: number, uno: string, varios: string) => `${n.toLocaleString("es-PE")} ${n === 1 ? uno : varios}`;
const leidos = (l: Importacion[]) => l.reduce((s, i) => s + i.Leidos, 0);
const bien = (l: Importacion[]) => l.filter((i) => !i.Motivo).length;

export function Importaciones({ personas }: { personas: Persona[] }) {
  const { data, error, isLoading } = useImportaciones();
  const { data: plantillas = [] } = usePlantillas();
  const [ver, setVer] = useState<"revisar" | "todo">("revisar");
  const [cuantos, setCuantos] = useState(PASO);

  if (isLoading) return <Skeleton className="h-64 w-full rounded-xl" />;
  const lista = data?.Importaciones ?? [];
  const nombre = (i: Importacion) => personas.find((u) => u.Id === i.UsuarioId)?.Nombre ?? "Cuenta eliminada";
  const deQuien = (i: Importacion) => i.Banco ?? plantillas.find((p) => p.Id === i.PlantillaId)?.Empresa ?? (i.Tipo === "ESTADO" ? "Banco sin reconocer" : "Lectura general");
  const grupos = (tipo: Importacion["Tipo"]) => {
    const m = new Map<string, Importacion[]>();
    for (const i of lista) if (i.Tipo === tipo) m.set(deQuien(i), [...(m.get(deQuien(i)) ?? []), i]);
    return [...m].sort((a, b) => b[1].length - a[1].length);
  };
  const mostradas = ver === "revisar" ? lista.filter((i) => i.Motivo) : lista;

  return (
    <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-2 xl:gap-5">
      <div className="flex flex-col gap-4 xl:gap-5">
        <Card role="region" aria-label="Lectura de archivos" className="gap-5 p-5 xl:p-6">
          <div>
            <h2 className="text-base font-semibold">Lectura de archivos</h2>
            <p className="text-sm text-muted-foreground">Últimos 90 días. No guarda el archivo ni sus montos.</p>
          </div>
          {error ? <p className="text-sm text-destructive">{mensajeError(error, "No se pudo consultar")}</p>
            : !data?.Disponible ? <p className="text-sm text-muted-foreground">Aún no se registra: falta preparar la base de datos.</p>
            : !lista.length ? <p className="text-sm text-muted-foreground">Todavía nadie subió un archivo.</p>
            : (["ESTADO", "BOLETA"] as const).map((tipo) => {
              const suyos = lista.filter((i) => i.Tipo === tipo);
              if (!suyos.length) return null;
              return (
                <section key={tipo} aria-label={tipo === "ESTADO" ? "Estados de cuenta" : "Boletas"}>
                  <div className="flex items-baseline justify-between gap-3 border-b border-border pb-2">
                    <h3 className="text-sm font-semibold">{tipo === "ESTADO" ? "Estados de cuenta" : "Boletas"}</h3>
                    <p className="text-sm tabular-nums"><strong className="text-lg font-semibold">{Math.round((bien(suyos) / suyos.length) * 100)} %</strong> leídos bien</p>
                  </div>
                  <ul className="divide-y divide-border">
                    {grupos(tipo).map(([quien, l]) => (
                      <li key={quien} className="py-3 text-sm last:pb-0">
                        <div className="flex items-baseline justify-between gap-3">
                          <span className="min-w-0 truncate font-medium" title={quien}>{quien}</span>
                          <span className="shrink-0 tabular-nums">{bien(l)} de {l.length}</span>
                        </div>
                        <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden="true"><div className="h-full rounded-full bg-primary" style={{ width: `${(bien(l) / l.length) * 100}%` }} /></div>
                        <p className="mt-1.5 text-xs text-muted-foreground tabular-nums">{tipo === "ESTADO" ? plural(leidos(l), "movimiento reconocido", "movimientos reconocidos") : plural(leidos(l), "concepto reconocido", "conceptos reconocidos")}</p>
                      </li>
                    ))}
                  </ul>
                </section>
              );
            })}
        </Card>
        <Plantillas />
      </div>

      {lista.length > 0 && (
        <Card role="region" aria-label="Últimos archivos" className="gap-4 p-5 xl:p-6">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <h2 className="text-base font-semibold">Últimos archivos</h2>
            <Segmentos etiqueta="Qué archivos" valor={ver} onChange={(v) => { setVer(v); setCuantos(PASO); }} opciones={[{ valor: "revisar", etiqueta: `Con falla (${lista.length - bien(lista)})` }, { valor: "todo", etiqueta: "Todos" }]} />
          </div>
          {mostradas.length ? (
            <ul className="divide-y divide-border">
              {mostradas.slice(0, cuantos).map((i) => (
                <li key={i.Id} className="flex gap-3 py-3.5 first:pt-0 last:pb-0">
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-muted">{i.Motivo ? <TriangleAlert className="size-[18px] text-destructive" aria-hidden="true" /> : <FileText className="size-[18px]" aria-hidden="true" />}</span>
                  <div className="min-w-0 flex-1 text-xs text-muted-foreground">
                    <p className="text-sm font-semibold text-foreground">{i.Motivo ? MOTIVOS[i.Motivo] ?? "No se pudo leer" : "Se leyó bien"}</p>
                    <p className="mt-1 break-words">{i.Tipo === "ESTADO" ? "Estado de cuenta" : "Boleta"} · {deQuien(i)} · {i.Formato === "PDF" ? "PDF" : "Excel"} · {plural(i.Leidos, i.Tipo === "ESTADO" ? "movimiento" : "concepto", i.Tipo === "ESTADO" ? "movimientos" : "conceptos")}</p>
                    <p className="mt-0.5 break-words">{nombre(i)} · {cuando(i.Fecha)}</p>
                  </div>
                </li>
              ))}
            </ul>
          ) : <p className="flex items-center gap-2 text-sm"><CircleCheck className="size-4 text-positivo" aria-hidden="true" /> Ninguno falló.</p>}
          {mostradas.length > cuantos && <Button variant="outline" className="h-11 self-start px-5" onClick={() => setCuantos(cuantos + 20)}>Ver más</Button>}
        </Card>
      )}
    </div>
  );
}
