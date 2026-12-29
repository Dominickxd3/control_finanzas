import { useState } from "react";
import { LogOut, Trash2 } from "lucide-react";

import { FilaIngreso, RESULTADO, sesionAbierta } from "@/components/accesos/piezas";
import { Estado } from "@/components/comun";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import type { IngresoRegistrado, Persona } from "@/lib/types";
import type { AccionesAcceso } from "@/lib/use-accesos";

const SELECTOR = "h-11 min-w-0 sm:flex-1 rounded-full border border-border bg-card px-4 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 md:text-sm";
const PASO = 20;
type Props = { ingresos: IngresoRegistrado[]; personas: Persona[]; sesionActual: number | null; acciones: AccionesAcceso };

/** Primero quien esta dentro ahora; al costado, lo que ya paso. */
export function Ingresos({ ingresos, personas, sesionActual, acciones }: Props) {
  const [persona, setPersona] = useState("");
  const [resultado, setResultado] = useState("");
  const [cuantos, setCuantos] = useState(PASO);
  const nombres = new Map(personas.map((u) => [u.Id, u.Nombre]));
  const nombre = (a: IngresoRegistrado) => nombres.get(a.UsuarioId) ?? "Cuenta eliminada";
  const abiertas = ingresos.filter(sesionAbierta);
  const pasados = ingresos.filter((a) => !sesionAbierta(a));
  const historial = pasados.filter((a) => (!persona || a.UsuarioId === Number(persona)) && (!resultado || a.Resultado === resultado));

  return (
    <div className="grid grid-cols-1 items-start gap-4 2xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] 2xl:gap-5">
      <Card role="region" aria-label="Sesiones abiertas" className="gap-4 p-5 xl:p-6">
        <div>
          <h2 className="text-base font-semibold">Sesiones abiertas ({abiertas.length})</h2>
          <p className="text-sm text-muted-foreground">Quién puede usar la app ahora mismo. Al cerrar una, ese equipo tendrá que ingresar de nuevo.</p>
        </div>
        {abiertas.length ? (
          <ul className="divide-y divide-border">
            {abiertas.map((a) => (
              <FilaIngreso key={a.Id} a={a} titulo={nombre(a)} estados={a.Id === sesionActual && <Estado tono="bien">Este equipo</Estado>}>
                {a.Id !== sesionActual && <Button variant="outline" className="h-11 px-4" disabled={acciones.ocupado} onClick={() => void acciones.cerrarSesion(a)}><LogOut /> Cerrar sesión</Button>}
              </FilaIngreso>
            ))}
          </ul>
        ) : <p className="py-6 text-center text-sm text-muted-foreground">Nadie tiene una sesión abierta.</p>}
      </Card>

      <Card role="region" aria-label="Historial" className="gap-4 p-5 xl:p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-semibold">Historial</h2>
            <p className="text-sm text-muted-foreground">Últimos 90 días. Se anota solo.</p>
          </div>
          {pasados.length > 0 && (
            <div className="flex gap-2 max-sm:flex-col sm:w-96 sm:shrink-0">
              {personas.length > 1 && (
                <select aria-label="Persona" className={SELECTOR} value={persona} onChange={(e) => setPersona(e.target.value)}>
                  <option value="">Todas las personas</option>
                  {personas.map((u) => <option key={u.Id} value={u.Id}>{u.Nombre}</option>)}
                </select>
              )}
              <select aria-label="Resultado" className={SELECTOR} value={resultado} onChange={(e) => setResultado(e.target.value)}>
                <option value="">Todo</option>
                {Object.entries(RESULTADO).map(([valor, [, texto]]) => <option key={valor} value={valor}>{texto}</option>)}
              </select>
            </div>
          )}
        </div>
        {historial.length ? (
          <ul className="divide-y divide-border">
            {historial.slice(0, cuantos).map((a) => {
              const [tono, texto] = RESULTADO[a.Resultado];
              return (
                <FilaIngreso key={a.Id} a={a} titulo={nombre(a)} estados={<Estado tono={tono}>{texto}</Estado>}>
                  <Button variant="ghost" size="icon" className="size-11 self-end text-destructive hover:text-destructive sm:self-center" aria-label={`Eliminar registro de ${nombre(a)}: ${texto}`} disabled={acciones.ocupado} onClick={() => void acciones.eliminarIngreso(a)}><Trash2 /></Button>
                </FilaIngreso>
              );
            })}
          </ul>
        ) : <p className="py-6 text-center text-sm text-muted-foreground">{pasados.length ? "Nada coincide con el filtro." : "Aquí verá las sesiones cerradas y los intentos fallidos."}</p>}
        {historial.length > cuantos && <Button variant="outline" className="h-11 self-start px-5" onClick={() => setCuantos(cuantos + PASO)}>Ver más</Button>}
      </Card>
    </div>
  );
}
