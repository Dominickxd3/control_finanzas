import { useEffect, useState, type FormEvent } from "react";
import { Ban, KeyRound, Loader2, Monitor, Pencil, ShieldCheck, SlidersHorizontal, Smartphone } from "lucide-react";
import { toast } from "sonner";
import { claveSchema, nombreSchema } from "@cf/shared";

import { Registro } from "@/components/accesos/configuracion";
import { cuando, equipo } from "@/components/accesos/piezas";
import { Estado } from "@/components/comun";
import { ElegirTarjeta } from "@/components/tarjetas/elegir-tarjeta";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { apiRequest } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { confirmar } from "@/lib/confirmar";
import { mensajeError, usePerfil, useRefrescar, useSesiones, useSoporte, useTarjetas } from "@/lib/data";
import { verRecorrido } from "@/lib/recorrido";
import { sonar } from "@/lib/sonido";
import type { Sesion } from "@/lib/types";
import { useUI } from "@/lib/ui-store";
import { validar } from "@/lib/validar";

/* Mi perfil: cambiar el nombre, seguridad de la cuenta y preferencias. */

function Titulo({ id, icono: Icono, children }: { id: string; icono: typeof KeyRound; children: string }) {
  return (
    <div className="flex items-center gap-3">
      <span aria-hidden="true" className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-accent"><Icono className="size-5" /></span>
      <h2 id={id} className="text-base font-semibold">{children}</h2>
    </div>
  );
}

export function EditarNombre({ nombre }: { nombre: string }) {
  const { token, renombrar } = useAuth();
  const refrescar = useRefrescar();
  const [abierto, setAbierto] = useState(false);
  const [valor, setValor] = useState("");
  const [guardando, setGuardando] = useState(false);
  useEffect(() => {
    if (abierto) setValor(nombre);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- solo al abrir: no debe borrar lo que se escribe
  }, [abierto]);

  async function guardar(e: FormEvent) {
    e.preventDefault();
    const datos = validar(nombreSchema, { Nombre: valor });
    if (!datos) return;
    setGuardando(true);
    try {
      await apiRequest("/auth/perfil", { method: "PATCH", body: datos, token });
      renombrar(datos.Nombre);
      await refrescar("perfil");
      toast.success("Nombre actualizado");
      setAbierto(false);
    } catch (err) {
      toast.error(mensajeError(err, "No se pudo guardar"));
    } finally {
      setGuardando(false);
    }
  }

  return (
    <>
      <Button variant="outline" size="icon" className="size-11 shrink-0" aria-label="Editar nombre" onClick={() => setAbierto(true)}><Pencil /></Button>
      <Dialog open={abierto} onOpenChange={(a) => !guardando && setAbierto(a)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Editar nombre</DialogTitle>
            <DialogDescription>Escríbalo como sale en su banco: con él se reconocen los envíos entre sus cuentas.</DialogDescription>
          </DialogHeader>
          <form onSubmit={guardar} className="flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="perfil-nombre">Nombre completo</Label>
              <Input id="perfil-nombre" autoComplete="name" required maxLength={100} className="h-12" value={valor} onChange={(e) => setValor(e.target.value)} />
            </div>
            <Pie guardando={guardando} onCancelar={() => setAbierto(false)} />
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}

const Pie = ({ guardando, onCancelar }: { guardando: boolean; onCancelar: () => void }) => (
  <DialogFooter className="gap-2 sm:gap-2">
    <Button type="button" variant="outline" className="h-12 sm:flex-1" disabled={guardando} onClick={onCancelar}>Cancelar</Button>
    <Button type="submit" className="h-12 sm:flex-1" disabled={guardando}>{guardando && <Loader2 className="animate-spin" />} Guardar</Button>
  </DialogFooter>
);

const VACIA = { Actual: "", Nueva: "", Repetida: "" };

function CambiarClave({ email }: { email: string }) {
  const token = useAuth((s) => s.token);
  const refrescar = useRefrescar();
  const [abierto, setAbierto] = useState(false);
  const [clave, setClave] = useState(VACIA);
  const [guardando, setGuardando] = useState(false);
  const abrir = (a: boolean) => { setClave(VACIA); setAbierto(a); };

  async function guardar(e: FormEvent) {
    e.preventDefault();
    if (clave.Nueva !== clave.Repetida) return void toast.error("La contraseña nueva no coincide en los dos campos");
    const datos = validar(claveSchema, { Actual: clave.Actual, Nueva: clave.Nueva });
    if (!datos) return;
    setGuardando(true);
    try {
      await apiRequest("/auth/clave", { method: "POST", body: datos, token });
      toast.success("Contraseña cambiada", { description: "Se cerraron sus otras sesiones." });
      abrir(false);
      await refrescar("sesiones");
    } catch (err) {
      toast.error(mensajeError(err, "No se pudo cambiar"));
    } finally {
      setGuardando(false);
    }
  }

  return (
    <>
      <Button variant="outline" className="h-11 shrink-0 px-5" aria-label="Cambiar contraseña" onClick={() => abrir(true)}>Cambiar</Button>
      <Dialog open={abierto} onOpenChange={(a) => !guardando && abrir(a)}>
        <DialogContent className="max-h-seguro overflow-y-auto sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Cambiar contraseña</DialogTitle>
            <DialogDescription>Se cerrarán sus sesiones en otros equipos.</DialogDescription>
          </DialogHeader>
          <form onSubmit={guardar} className="flex flex-col gap-4">
            {/* Para que el gestor de contrasenas sepa de que cuenta es */}
            <input type="text" autoComplete="username" value={email} readOnly hidden />
            {([["Actual", "Contraseña actual", "current-password"], ["Nueva", "Contraseña nueva", "new-password"], ["Repetida", "Repita la contraseña nueva", "new-password"]] as const).map(([campo, etiqueta, completar]) => (
              <div key={campo} className="flex flex-col gap-1.5">
                <Label htmlFor={`clave-${campo}`}>{etiqueta}</Label>
                <Input id={`clave-${campo}`} type="password" autoComplete={completar} required minLength={campo === "Actual" ? undefined : 8} maxLength={200} className="h-12"
                  value={clave[campo]} onChange={(e) => setClave((c) => ({ ...c, [campo]: e.target.value }))} />
              </div>
            ))}
            <Pie guardando={guardando} onCancelar={() => abrir(false)} />
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}

export function SeguridadCard({ email }: { email: string }) {
  const token = useAuth((s) => s.token);
  const { data: sesiones, isError } = useSesiones();
  const refrescar = useRefrescar();
  const [cerrando, setCerrando] = useState(false);
  const otras = sesiones?.filter((s) => !s.Actual) ?? [];
  const conGoogle = sesiones?.some((s) => s.Actual && s.Metodo === "G");

  async function cerrar(s?: Sesion) {
    if (!s && !(await confirmar("¿Cerrar las demás sesiones?", "Tendrá que volver a ingresar en esos equipos. En este seguirá dentro.", "Cerrar"))) return;
    setCerrando(true);
    try {
      await apiRequest("/auth/sesiones/cerrar", { method: "POST", body: s ? { Id: s.Id } : {}, token });
      toast.success(s ? "Sesión cerrada" : "Se cerraron las demás sesiones");
    } catch (err) {
      toast.error(mensajeError(err, "No se pudo cerrar"));
    } finally {
      await refrescar("sesiones");
      setCerrando(false);
    }
  }

  return (
    <Card role="region" aria-labelledby="seguridad" className="entra gap-4 p-5">
      <Titulo id="seguridad" icono={ShieldCheck}>Seguridad</Titulo>
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="font-medium">Contraseña</p>
          {conGoogle && <p className="text-sm text-muted-foreground">Entró con Google: no la necesita para ingresar.</p>}
        </div>
        <CambiarClave email={email} />
      </div>
      <div className="border-t border-border pt-4">
        <div className="flex min-h-11 items-center justify-between gap-3">
          <h3 className="font-medium">Dónde está abierta su cuenta</h3>
          {otras.length > 1 && <Button variant="outline" className="h-11 shrink-0 px-4" disabled={cerrando} onClick={() => void cerrar()}>Cerrar las demás</Button>}
        </div>
        {isError ? <p className="text-sm text-muted-foreground">No se pudo consultar.</p> : (
          <ul className="divide-y divide-border">
            {sesiones?.map((s) => {
              const Icono = /iPhone|iPad|Android/.test(s.Navegador ?? "") ? Smartphone : Monitor;
              return (
                <li key={s.Id} className="flex min-h-14 items-center gap-3 py-2">
                  <Icono className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                  <div className="min-w-0 flex-1">
                    <p className="break-words">{equipo(s.Navegador)}</p>
                    <p className="text-sm text-muted-foreground tabular-nums">{cuando(s.Fecha)}</p>
                  </div>
                  {s.Actual ? <Estado tono="neutro">Este equipo</Estado>
                    : <Button variant="outline" className="h-11 shrink-0 px-4" disabled={cerrando} aria-label={`Cerrar ${equipo(s.Navegador)}, ${cuando(s.Fecha)}`} onClick={() => void cerrar(s)}>Cerrar</Button>}
                </li>
              );
            })}
          </ul>
        )}
      </div>
      <PermisoSoporte />
    </Card>
  );
}

const PLAZOS = [[1, "1 hora"], [24, "1 día"], [168, "7 días"]] as const;

/** Deja que un administrador vea la cuenta por un tiempo, sin cambiar nada, y muestra quien entro. */
function PermisoSoporte() {
  const token = useAuth((s) => s.token);
  const admin = usePerfil().data?.admin;
  const { data } = useSoporte();
  const refrescar = useRefrescar();
  const [guardando, setGuardando] = useState(false);
  if (admin !== false || !data?.Disponible) return null;

  async function permitir(Horas: number) {
    if (Horas && !(await confirmar("¿Permitir que vean su cuenta?", "Un administrador podrá ver sus montos y movimientos para ayudarle. No podrá cambiar nada ni ver su contraseña, y usted puede retirarlo cuando quiera.", "Permitir"))) return;
    setGuardando(true);
    try {
      await apiRequest("/soporte", { method: "PUT", token, body: { Horas } });
      toast.success(Horas ? "Permiso activado" : "Permiso retirado", Horas ? undefined : { description: "Nadie más puede ver su cuenta." });
    } catch (err) {
      toast.error(mensajeError(err, "No se pudo guardar"));
    } finally {
      await refrescar("soporte");
      setGuardando(false);
    }
  }

  return (
    <section aria-label="Ayuda del administrador" className="border-t border-border pt-4">
      <h3 className="font-medium">Ayuda del administrador</h3>
      <p className="text-sm text-muted-foreground">{data.Hasta ? `Puede ver su cuenta hasta el ${cuando(data.Hasta)}, sin cambiar nada.` : "Si necesita ayuda, permita que vea su cuenta por un tiempo. No podrá cambiar nada."}</p>
      <div className="mt-3 flex flex-wrap gap-2 *:h-11 *:flex-1 *:px-4">
        {data.Hasta ? <Button variant="outline" disabled={guardando} onClick={() => void permitir(0)}>Retirar permiso</Button>
          : PLAZOS.map(([h, texto]) => <Button key={h} variant="outline" disabled={guardando} aria-label={`Permitir por ${texto}`} onClick={() => void permitir(h)}>{texto}</Button>)}
      </div>
      {data.Registro.length > 0 && <div className="mt-3"><Registro lista={data.Registro} /></div>}
    </section>
  );
}

export function PreferenciasCard() {
  const { tema, alternarTema, sonido, setSonido, importarSolo, setImportarSolo, tarjetaPredeterminada, setTarjetaPredeterminada } = useUI();
  const { data: tarjetas } = useTarjetas();
  return (
    <Card role="region" aria-labelledby="preferencias" className="entra gap-2 p-5">
      <Titulo id="preferencias" icono={SlidersHorizontal}>Preferencias</Titulo>
      <div className="divide-y divide-border">
        <Interruptor activo={tema === "oscuro"} onCambiar={alternarTema}>Modo oscuro</Interruptor>
        <Interruptor activo={sonido} onCambiar={() => { setSonido(!sonido); if (!sonido) sonar(); }}>Sonido de las notificaciones</Interruptor>
        <Interruptor activo={importarSolo} onCambiar={() => setImportarSolo(!importarSolo)}>Registrar estados de cuenta sin revisar la lista</Interruptor>
        {!!tarjetas?.length && (
          <div className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
            <Label htmlFor="tarjeta-habitual" className="text-base font-normal md:text-sm">Tarjeta para gastos nuevos</Label>
            <ElegirTarjeta id="tarjeta-habitual" tarjetas={tarjetas} valor={tarjetas.some((t) => t.Id === tarjetaPredeterminada) ? String(tarjetaPredeterminada) : ""}
              alElegir={(v) => setTarjetaPredeterminada(Number(v) || null)} otras={[{ valor: "", nombre: "Ninguna", icono: Ban }]} otrasPrimero className="sm:w-64 md:text-sm" />
          </div>
        )}
        <div className="flex min-h-14 items-center justify-between gap-4 py-2">
          <span>Recorrido por la app</span>
          <Button variant="outline" className="h-11 shrink-0 px-5" aria-label="Ver recorrido por la app" onClick={verRecorrido}>Ver</Button>
        </div>
      </div>
    </Card>
  );
}

function Interruptor({ activo, onCambiar, children }: { activo: boolean; onCambiar: () => void; children: string }) {
  return (
    <button type="button" role="switch" aria-checked={activo} onClick={onCambiar}
      className="group flex min-h-14 w-full items-center justify-between gap-4 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring">
      <span className="min-w-0">{children}</span>
      <span aria-hidden="true" className="flex h-7 w-12 shrink-0 items-center rounded-full bg-zinc-400 p-0.5 transition-colors duration-200 group-aria-checked:bg-primary dark:bg-zinc-600">
        <span className="size-6 rounded-full bg-white shadow-sm transition-transform duration-200 group-aria-checked:translate-x-5 dark:group-aria-checked:bg-zinc-900" />
      </span>
    </button>
  );
}
