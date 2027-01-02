import { useRef, useState } from "react";
import { MODULOS, type Modulo } from "@cf/shared";
import { Ban, Check, Minus, Pencil, Trash2 } from "lucide-react";
import { motion } from "motion/react";

import { ConfiguracionDe } from "@/components/accesos/configuracion";
import { ErroresDe } from "@/components/accesos/errores";
import { Avatar, cuando, EstadoPersona, FilaIngreso, RESULTADO, sesionAbierta, Vacio } from "@/components/accesos/piezas";
import { Estado } from "@/components/comun";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import type { IngresoRegistrado, Persona } from "@/lib/types";
import type { AccionesAcceso } from "@/lib/use-accesos";

const CON_BUSCADOR = 6;
const ULTIMOS = 5;
type Props = { lista: Persona[]; ingresos: IngresoRegistrado[]; yo?: number; acciones: AccionesAcceso; onEditar: (u: Persona) => void };

/** Como el Wallet: a la izquierda se elige y a la derecha (en movil, debajo) esta el detalle. */
export function Personas({ lista, ingresos, yo, acciones, onEditar }: Props) {
  const [id, setId] = useState<number | null>(null);
  const [busca, setBusca] = useState("");
  const detalle = useRef<HTMLDivElement>(null);
  const actual = lista.find((u) => u.Id === id) ?? lista[0];
  if (!actual) return <Vacio>Aún no hay personas.</Vacio>;
  const visibles = lista.filter((u) => `${u.Nombre} ${u.Email}`.toLowerCase().includes(busca.trim().toLowerCase()));

  function elegir(u: Persona) {
    setId(u.Id);
    if (window.innerWidth < 1024) detalle.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }
  return (
    <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,20rem)_minmax(0,1fr)] 2xl:grid-cols-[minmax(0,26rem)_minmax(0,1fr)] 2xl:gap-5">
      <Card className="gap-2 p-2">
        {lista.length >= CON_BUSCADOR && <Input type="search" aria-label="Buscar persona" placeholder="Buscar por nombre o correo" className="h-11" value={busca} onChange={(e) => setBusca(e.target.value)} />}
        <ul className="flex flex-col gap-1">
          {visibles.map((u) => (
            <li key={u.Id}>
              <button type="button" aria-pressed={u.Id === actual.Id} onClick={() => elegir(u)}
                className={`flex w-full items-center gap-3 rounded-lg p-3 text-left text-sm outline-none transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring ${u.Id === actual.Id ? "bg-muted ring-1 ring-foreground/20" : ""}`}>
                <Avatar nombre={u.Nombre} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{u.Nombre}{u.Id === yo && <span className="font-normal text-muted-foreground"> (usted)</span>}</span>
                  <span className="block truncate text-xs text-muted-foreground">{u.Email}</span>
                </span>
                {u.Estado !== "A" && <Estado tono="mal">{u.Estado === "B" ? "Bloqueado" : "Rechazado"}</Estado>}
              </button>
            </li>
          ))}
          {!visibles.length && <li className="p-6 text-center text-sm text-muted-foreground">Nadie coincide con «{busca}».</li>}
        </ul>
      </Card>
      <div ref={detalle} className="min-w-0 scroll-mt-20">
        <Detalle key={actual.Id} u={actual} soyYo={actual.Id === yo} ingresos={ingresos.filter((a) => a.UsuarioId === actual.Id)} acciones={acciones} onEditar={onEditar} />
      </div>
    </div>
  );
}

function Detalle({ u, soyYo, ingresos, acciones, onEditar }: { u: Persona; soyYo: boolean; ingresos: IngresoRegistrado[]; acciones: AccionesAcceso; onEditar: (u: Persona) => void }) {
  const boton = "h-11 px-4 max-sm:flex-1";
  return (
    <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2 }} className="flex flex-col gap-4 2xl:gap-5">
      <Card className="gap-5 p-5 xl:p-6">
        <div className="flex flex-col gap-4 xl:flex-row xl:items-center">
          <div className="flex min-w-0 flex-1 items-center gap-4">
            <Avatar nombre={u.Nombre} grande />
            <div className="min-w-0">
              <h2 className="text-lg font-semibold break-words">{u.Nombre}</h2>
              <p className="truncate text-sm text-muted-foreground" title={u.Email}>{u.Email}</p>
              <p className="mt-1.5 flex flex-wrap gap-1.5"><EstadoPersona u={u} /></p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {u.Estado !== "A" && <Button className={boton} disabled={acciones.ocupado} onClick={() => void acciones.aceptar(u)}><Check /> Dar acceso</Button>}
            <Button variant="outline" className={boton} onClick={() => onEditar(u)}><Pencil /> Editar</Button>
            {!soyYo && u.Estado === "A" && <Button variant="outline" className={boton} disabled={acciones.ocupado} onClick={() => void acciones.bloquear(u)}><Ban /> Bloquear</Button>}
            {!soyYo && <Button variant="outline" className={`${boton} text-destructive hover:text-destructive`} disabled={acciones.ocupado} onClick={() => void acciones.eliminar(u)}><Trash2 /> Eliminar</Button>}
          </div>
        </div>
        <dl className="grid grid-cols-1 gap-4 border-t border-border pt-5 text-sm sm:grid-cols-3">
          <Dato nombre="Último ingreso">{u.UltimoIngreso ? cuando(u.UltimoIngreso) : "Aún no ingresa"}</Dato>
          <Dato nombre="Dispositivos conectados">{u.Sesiones}</Dato>
          <Dato nombre="Cuenta creada">{cuando(u.FechaCreacion)}</Dato>
        </dl>
      </Card>

      <ConfiguracionDe u={u} soyYo={soyYo} />
      <ErroresDe id={u.Id} />
      <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] 2xl:gap-5">
        <Card role="region" aria-label="Módulos" className="gap-3 p-5 xl:p-6">
          <h3 className="text-base font-semibold">Módulos que puede usar</h3>
          <ul className="divide-y divide-border text-sm">
            {(Object.entries(MODULOS) as [Modulo, string][]).map(([m, nombre]) => {
              const puede = !u.Bloqueados.includes(m);
              return (
                <li key={m} className={`flex items-center justify-between gap-3 py-2.5 ${puede ? "" : "text-muted-foreground"}`}>
                  {nombre}
                  <span className="flex items-center gap-1.5 text-xs">{puede ? <><Check className="size-4 text-positivo" aria-hidden="true" /> Permitido</> : <><Minus className="size-4" aria-hidden="true" /> Sin acceso</>}</span>
                </li>
              );
            })}
          </ul>
        </Card>
        <Card role="region" aria-label="Actividad" className="gap-4 p-5 xl:p-6">
          <h3 className="text-base font-semibold">Actividad reciente</h3>
          {ingresos.length ? (
            <ul className="divide-y divide-border">
              {ingresos.slice(0, ULTIMOS).map((a) => (
                <FilaIngreso key={a.Id} a={a} titulo={RESULTADO[a.Resultado][1]} estados={sesionAbierta(a) && <Estado tono="bien">Sesión abierta</Estado>} />
              ))}
            </ul>
          ) : <p className="py-6 text-center text-sm text-muted-foreground">Sin ingresos en los últimos 90 días.</p>}
        </Card>
      </div>
    </motion.div>
  );
}

function Dato({ nombre, children }: { nombre: string; children: React.ReactNode }) {
  return <div><dt className="text-muted-foreground">{nombre}</dt><dd className="mt-0.5 font-semibold">{children}</dd></div>;
}
