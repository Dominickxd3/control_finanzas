import { useState } from "react";
import { CircleCheck, TriangleAlert } from "lucide-react";

import { cuando, equipo } from "@/components/accesos/piezas";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { mensajeError, useErroresDe } from "@/lib/data";

/* Que le fallo a una persona, donde y cuando. No trae montos ni movimientos. */

const PRIMEROS = 5;
const ACCION: Record<string, string> = { GET: "Al abrir", POST: "Al guardar", PATCH: "Al cambiar", PUT: "Al cambiar", DELETE: "Al eliminar" };
const SECCION: Record<string, string> = {
  "": "Inicio", tarjetas: "Wallet", "estados-tarjeta": "Wallet", transacciones: "Transacciones", categorias: "Categorías", ahorros: "Metas de ahorro", "metas-ahorro": "Metas de ahorro",
  boletas: "Mis boletas", reportes: "Reportes", perfil: "Mi perfil", auth: "Mi perfil", "plan-mensual": "Plan del mes", "correo-avisos": "Avisos por correo", telegram: "Telegram", buzon: "Correos del banco",
  accesos: "Control de accesos", administracion: "Control de accesos",
};

/** "POST /api/transacciones/importar" -> "Al guardar en Transacciones" */
export function lugarDelError(lugar: string): string {
  const [, metodo, ruta] = /^(?:([A-Z]+) )?(\/.*)?$/.exec(lugar) ?? [];
  const parte = (ruta ?? "").replace(/^\/api/, "").split("/")[1] ?? "";
  const seccion = SECCION[parte] ?? parte;
  return metodo ? `${ACCION[metodo] ?? "Al usar"} ${metodo === "GET" ? "" : "en "}${seccion}` : `En la pantalla ${seccion}`;
}

export function ErroresDe({ id }: { id: number }) {
  const { data, error, isLoading } = useErroresDe(id);
  const [todos, setTodos] = useState(false);
  const lista = data?.Errores ?? [];
  return (
    <Card role="region" aria-label="Errores" className="gap-4 p-5 xl:p-6">
      <div>
        <h3 className="text-base font-semibold">Errores que tuvo{lista.length > 0 && ` (${lista.length})`}</h3>
        <p className="text-sm text-muted-foreground">Últimos 90 días. No muestra sus montos ni movimientos.</p>
      </div>
      {isLoading ? <Skeleton className="h-16 w-full rounded-lg" />
        : error ? <p className="text-sm text-destructive">{mensajeError(error, "No se pudo consultar")}</p>
        : !data?.Disponible ? <p className="text-sm text-muted-foreground">Aún no se registran: falta preparar la base de datos.</p>
        : !lista.length ? <p className="flex items-center gap-2 text-sm"><CircleCheck className="size-4 text-positivo" aria-hidden="true" /> No tuvo ninguno.</p>
        : (
          <ul className="divide-y divide-border">
            {lista.slice(0, todos ? undefined : PRIMEROS).map((e) => (
              <li key={e.Id} className="flex gap-3 py-3.5 first:pt-0 last:pb-0">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-muted"><TriangleAlert className="size-[18px] text-destructive" aria-hidden="true" /></span>
                <div className="min-w-0 flex-1 text-xs text-muted-foreground">
                  <p className="text-sm font-semibold break-words text-foreground">{e.Mensaje}</p>
                  <p className="mt-1 break-words">{lugarDelError(e.Lugar)} · {cuando(e.Fecha)} · {equipo(e.Navegador)}{e.Codigo && ` · código ${e.Codigo}`}</p>
                </div>
              </li>
            ))}
          </ul>
        )}
      {lista.length > PRIMEROS && <Button variant="outline" className="h-11 self-start px-5" onClick={() => setTodos(!todos)}>{todos ? "Ver menos" : `Ver los ${lista.length}`}</Button>}
    </Card>
  );
}
