import { useState, type ReactNode } from "react";
import { MODULOS, type AccesoUsuarioInput, type Modulo } from "@cf/shared";
import { Check, History, Loader2, LogOut, MapPin, ShieldCheck, SlidersHorizontal, UserPlus, Users, X } from "lucide-react";
import { toast } from "sonner";

import { Encabezado, Estado, Segmentos } from "@/components/comun";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { apiRequest } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { confirmar } from "@/lib/confirmar";
import { mensajeError, useAdministracion, useRefrescar } from "@/lib/data";
import type { IngresoRegistrado, Persona } from "@/lib/types";

/* PAGINA: CONTROL DE ACCESOS (solo administrador) - solicitudes, personas con sus permisos e ingresos. */

const cuando = (f: string) => new Date(f).toLocaleString("es-PE", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });

/** "Chrome en Windows" */
export function equipo(ua: string | null): string {
  if (!ua) return "Equipo desconocido";
  const de = (l: [RegExp, string][]) => l.find(([re]) => re.test(ua))?.[1];
  const nav = de([[/Edg/, "Edge"], [/OPR|Opera/, "Opera"], [/Firefox/, "Firefox"], [/Chrome|CriOS/, "Chrome"], [/Safari/, "Safari"]]) ?? "Navegador";
  const so = de([[/iPhone/, "iPhone"], [/iPad/, "iPad"], [/Android/, "Android"], [/Windows/, "Windows"], [/Mac OS/, "Mac"], [/Linux/, "Linux"]]);
  return so ? `${nav} en ${so}` : nav;
}

const RESULTADO = {
  INGRESO: ["bien", "Ingresó"], SOLICITUD: ["neutro", "Pidió acceso"], CLAVE: ["mal", "Contraseña incorrecta"], NEGADO: ["mal", "No se le dejó entrar"],
} as const;
const SIN_PUNTO: Record<string, string> = { NO_ACEPTO: "No quiso compartirla", BLOQUEADA: "Bloqueada en su navegador", NO_DISPONIBLE: "Su equipo no la dio" };
const SEMANA = 7 * 86_400_000;

type Vista = "solicitudes" | "personas" | "ingresos";

export default function AccesosPage() {
  const token = useAuth((s) => s.token);
  const yo = useAuth((s) => s.user?.id);
  const refrescar = useRefrescar();
  const { data, error, isLoading } = useAdministracion();
  const [elegida, setElegida] = useState<Vista | null>(null);
  const [permisos, setPermisos] = useState<Persona | null>(null);
  const [ocupado, setOcupado] = useState(false);

  const usuarios = data?.usuarios ?? [];
  const pendientes = usuarios.filter((u) => u.Estado === "P");
  const personas = usuarios.filter((u) => u.Estado !== "P");
  const nombres = new Map(usuarios.map((u) => [u.Id, u.Nombre]));
  const vista = elegida ?? (pendientes.length ? "solicitudes" : "personas");

  async function pedir(ruta: string, method: "PATCH" | "POST", exito: string, body?: AccesoUsuarioInput) {
    setOcupado(true);
    try {
      await apiRequest(`/administracion/${ruta}`, { method, token, body });
      toast.success(exito);
      return true;
    } catch (e) {
      toast.error(mensajeError(e, "No se pudo guardar"));
      return false;
    } finally {
      await refrescar("administracion");
      setOcupado(false);
    }
  }
  const cambiar = (u: Persona, body: AccesoUsuarioInput, exito: string) => pedir(`usuarios/${u.Id}`, "PATCH", exito, body);
  async function preguntar(u: Persona, estado: "R" | "B") {
    const [titulo, texto, boton] = estado === "R"
      ? ["¿Rechazar solicitud?", `${u.Nombre} (${u.Email}) no podrá ingresar. Puede aceptarla después desde Personas.`, "Rechazar"]
      : ["¿Bloquear acceso?", `Se cerrarán las sesiones de ${u.Nombre} y no podrá ingresar. Sus datos se conservan.`, "Bloquear"];
    if (await confirmar(titulo, texto, boton)) await cambiar(u, { Estado: estado }, estado === "R" ? "Solicitud rechazada" : "Acceso bloqueado");
  }

  return (
    <div className="flex flex-col gap-4">
      <Encabezado titulo="Control de accesos" detalle={pendientes.length ? `${pendientes.length} solicitud${pendientes.length === 1 ? "" : "es"} por revisar` : "Sin solicitudes por revisar"} />
      <Segmentos etiqueta="Sección" className="sm:self-start" valor={vista} onChange={setElegida}
        opciones={[
          { valor: "solicitudes", etiqueta: `Solicitudes (${pendientes.length})`, icono: UserPlus },
          { valor: "personas", etiqueta: "Personas", icono: Users },
          { valor: "ingresos", etiqueta: "Ingresos", icono: History },
        ]} />

      {isLoading ? <Skeleton className="h-64 w-full rounded-xl" /> : error ? (
        <Card className="items-center gap-3 p-6 text-center">
          <p className="text-destructive">{mensajeError(error, "No se pudo cargar")}</p>
          <Button className="h-11 px-5" onClick={() => void refrescar("administracion")}>Reintentar</Button>
        </Card>
      ) : vista === "solicitudes" ? (
        <Lista vacia="No hay solicitudes. Cuando alguien se registre, aparecerá aquí.">
          {pendientes.map((u) => (
            <Fila key={u.Id} titulo={u.Nombre} detalle={`${u.Email} · pidió acceso el ${cuando(u.FechaCreacion)}`}>
              <Button variant="outline" className="h-11 flex-1 px-4 sm:flex-none" disabled={ocupado} onClick={() => void preguntar(u, "R")}><X /> Rechazar</Button>
              <Button className="h-11 flex-1 px-4 sm:flex-none" disabled={ocupado} onClick={() => void cambiar(u, { Estado: "A" }, `${u.Nombre} ya puede ingresar`)}><Check /> Aceptar</Button>
            </Fila>
          ))}
        </Lista>
      ) : vista === "personas" ? (
        <Lista vacia="Aún no hay personas.">
          {personas.map((u) => (
            <Fila key={u.Id} titulo={u.Nombre}
              estados={<>
                {u.Estado === "A" ? <Estado tono="bien">Activo</Estado> : <Estado tono="mal">{u.Estado === "B" ? "Bloqueado" : "Rechazado"}</Estado>}
                {u.Rol === "A" && <Estado tono="neutro"><ShieldCheck aria-hidden="true" /> Administrador</Estado>}
                {u.Bloqueados.length > 0 && <Estado tono="neutro">Sin {u.Bloqueados.map((m) => MODULOS[m]).join(", ")}</Estado>}
              </>}
              detalle={`${u.Email} · ${u.UltimoIngreso ? `último ingreso ${cuando(u.UltimoIngreso)}` : "aún no ingresa"} · ${u.Sesiones} ${u.Sesiones === 1 ? "sesión abierta" : "sesiones abiertas"}`}>
              {u.Id === yo ? <span className="text-sm text-muted-foreground">Usted</span> : u.Estado === "A" ? <>
                <Button variant="outline" className="h-11 flex-1 px-4 sm:flex-none" onClick={() => setPermisos(u)}><SlidersHorizontal /> Permisos</Button>
                <Button variant="outline" className="h-11 flex-1 px-4 text-destructive hover:text-destructive sm:flex-none" disabled={ocupado} onClick={() => void preguntar(u, "B")}>Bloquear</Button>
              </> : (
                <Button className="h-11 flex-1 px-4 sm:flex-none" disabled={ocupado} onClick={() => void cambiar(u, { Estado: "A" }, `${u.Nombre} ya puede ingresar`)}><Check /> Dar acceso</Button>
              )}
            </Fila>
          ))}
        </Lista>
      ) : (
        <Lista vacia="Aún no hay ingresos registrados.">
          {(data?.accesos ?? []).map((a) => {
            const [tono, texto] = RESULTADO[a.Resultado];
            const abierta = a.Resultado === "INGRESO" && !a.CerradaEn && Date.now() - Date.parse(a.Fecha) < SEMANA;
            return (
              <Fila key={a.Id} titulo={nombres.get(a.UsuarioId) ?? "Cuenta eliminada"}
                estados={<><Estado tono={tono}>{texto}</Estado>{abierta && <Estado tono="neutro">Sesión abierta</Estado>}</>}
                detalle={`${cuando(a.Fecha)} · ${equipo(a.Navegador)}${a.Metodo === "G" ? " · con Google" : ""}${a.Ip ? ` · IP ${a.Ip}` : ""}`}
                extra={a.Resultado === "INGRESO" && <Lugar a={a} />}>
                {abierta && <Button variant="outline" className="h-11 flex-1 px-4 sm:flex-none" disabled={ocupado} onClick={() => void pedir(`sesiones/${a.Id}/cerrar`, "POST", "Sesión cerrada")}><LogOut /> Cerrar sesión</Button>}
              </Fila>
            );
          })}
        </Lista>
      )}
      <Permisos persona={permisos} ocupado={ocupado} onCerrar={() => setPermisos(null)}
        onGuardar={async (u, datos) => { if (await cambiar(u, datos, "Permisos guardados")) setPermisos(null); }} />
    </div>
  );
}

function Lugar({ a }: { a: IngresoRegistrado }) {
  if (a.Latitud === null || a.Longitud === null)
    return <span className="text-muted-foreground">Sin ubicación{a.SinUbicacion && `: ${SIN_PUNTO[a.SinUbicacion]?.toLowerCase() ?? ""}`}</span>;
  return (
    <a href={`https://www.google.com/maps?q=${a.Latitud},${a.Longitud}`} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center gap-1 font-medium underline underline-offset-[3px] sm:min-h-0">
      <MapPin className="size-3.5" aria-hidden="true" /> Ver en el mapa <span className="font-normal text-muted-foreground">(± {a.PrecisionM} m)</span>
    </a>
  );
}

function Lista({ vacia, children }: { vacia: string; children: ReactNode[] }) {
  if (!children.length) return <Card className="items-center p-10 text-center text-muted-foreground">{vacia}</Card>;
  return <ul className="divide-y divide-border rounded-xl border border-border bg-card">{children}</ul>;
}

function Fila({ titulo, estados, detalle, extra, children }: { titulo: string; estados?: ReactNode; detalle: string; extra?: ReactNode; children?: ReactNode }) {
  return (
    <li className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
      <div className="min-w-0 flex-1 text-sm">
        <p className="flex flex-wrap items-center gap-2"><strong className="truncate font-semibold" title={titulo}>{titulo}</strong>{estados}</p>
        <p className="mt-1 text-xs break-words text-muted-foreground">{detalle}</p>
        {extra && <p className="mt-1 text-xs">{extra}</p>}
      </div>
      {children && <div className="flex shrink-0 flex-wrap items-center gap-2 empty:hidden">{children}</div>}
    </li>
  );
}

function Permisos({ persona, ocupado, onCerrar, onGuardar }: { persona: Persona | null; ocupado: boolean; onCerrar: () => void; onGuardar: (u: Persona, d: AccesoUsuarioInput) => void }) {
  return (
    <Dialog open={!!persona} onOpenChange={(a) => !a && onCerrar()}>
      <DialogContent className="max-h-dvh overflow-y-auto sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Permisos de {persona?.Nombre}</DialogTitle>
          <DialogDescription>Quite la marca a lo que no debe usar. Cada persona solo ve sus propios datos.</DialogDescription>
        </DialogHeader>
        {persona && (
          <form key={persona.Id} onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            onGuardar(persona, { Rol: f.has("admin") ? "A" : "U", Bloqueados: (Object.keys(MODULOS) as Modulo[]).filter((m) => !f.has(m)) });
          }}>
            <fieldset>
              <legend className="mb-1 text-sm font-semibold">Módulos</legend>
              {(Object.entries(MODULOS) as [Modulo, string][]).map(([m, nombre]) => <Marca key={m} name={m} texto={nombre} marcada={!persona.Bloqueados.includes(m)} />)}
            </fieldset>
            <div className="mt-2 border-t border-border pt-2">
              <Marca name="admin" texto="Administrador: acepta solicitudes y cambia accesos" marcada={persona.Rol === "A"} />
            </div>
            <DialogFooter className="mt-4 flex-row gap-2">
              <Button type="button" variant="outline" className="h-12 flex-1" onClick={onCerrar}>Cancelar</Button>
              <Button type="submit" className="h-12 flex-1" disabled={ocupado}>{ocupado && <Loader2 className="animate-spin" />} Guardar</Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

function Marca({ name, texto, marcada }: { name: string; texto: string; marcada: boolean }) {
  return (
    <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm">
      <input type="checkbox" name={name} defaultChecked={marcada} className="size-5 shrink-0 accent-primary" /> {texto}
    </label>
  );
}
