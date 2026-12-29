import { Check, X } from "lucide-react";

import { Avatar, cuando, Vacio } from "@/components/accesos/piezas";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import type { Persona } from "@/lib/types";
import type { AccionesAcceso } from "@/lib/use-accesos";

/** Quienes se registraron y esperan que alguien los acepte. */
export function Solicitudes({ lista, acciones }: { lista: Persona[]; acciones: AccionesAcceso }) {
  if (!lista.length) return <Vacio>No hay solicitudes. Cuando alguien se registre, aparecerá aquí.</Vacio>;
  return (
    <ul className="grid grid-cols-1 gap-4 lg:grid-cols-2 2xl:grid-cols-3">
      {lista.map((u) => (
        <li key={u.Id}>
          <Card className="h-full justify-between gap-5 p-5">
            <div className="flex items-center gap-3">
              <Avatar nombre={u.Nombre} grande />
              <div className="min-w-0 text-sm">
                <p className="truncate text-base font-semibold" title={u.Nombre}>{u.Nombre}</p>
                <p className="truncate text-muted-foreground" title={u.Email}>{u.Email}</p>
                <p className="text-xs text-muted-foreground">Pidió acceso el {cuando(u.FechaCreacion)}</p>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <Button variant="outline" className="h-11" disabled={acciones.ocupado} onClick={() => void acciones.rechazar(u)}><X /> Rechazar</Button>
              <Button className="h-11" disabled={acciones.ocupado} onClick={() => void acciones.aceptar(u)}><Check /> Aceptar</Button>
            </div>
          </Card>
        </li>
      ))}
    </ul>
  );
}
