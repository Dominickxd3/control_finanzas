import { useState } from "react";
import { Bell, Eye, KeyRound, Loader2, LogIn, Mail, Send, ShieldCheck, type LucideIcon } from "lucide-react";
import { toast } from "sonner";

import type { CambioSoporte } from "@cf/shared";
import { cuando } from "@/components/accesos/piezas";
import { Estado } from "@/components/comun";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { apiRequest } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { confirmar } from "@/lib/confirmar";
import { mensajeError, useConfiguracionDe, useRefrescar } from "@/lib/data";
import { abrirSoporte } from "@/lib/soporte-activo";
import type { Persona, RegistroSoporte, Usuario } from "@/lib/types";

/* Como tiene configurada su cuenta una persona, sin montos ni movimientos, y la entrada a ella. */

const TIPO = { C: "Crédito", D: "Débito", B: "Billetera" } as const;
const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

const CAMBIO: Record<CambioSoporte, string> = { MOVIMIENTO: "movimientos", TARJETAS: "tarjetas", BOLETAS: "boletas", METAS: "metas de ahorro", PLAN: "el plan del mes", CATEGORIA: "categorías" };

export const queHizo = (r: RegistroSoporte) => (r.Accion in CAMBIO ? `${r.Por} registró o cambió ${CAMBIO[r.Accion as CambioSoporte]}${(r.Veces ?? 1) > 1 ? ` (${r.Veces} veces)` : ""}` : {
  PERMITIO: `Dio permiso${r.Vence ? ` hasta el ${cuando(r.Vence)}` : ""}`, RETIRO: "Retiró el permiso", ENTRO: `${r.Por} entró a la cuenta`, TELEGRAM: `${r.Por} desconectó Telegram`, AVISOS: `${r.Por} apagó los avisos por correo`,
}[r.Accion as Exclude<RegistroSoporte["Accion"], CambioSoporte>]);

export function ConfiguracionDe({ u, soyYo }: { u: Persona; soyYo: boolean }) {
  const { data, error, isLoading } = useConfiguracionDe(u.Id);
  const token = useAuth((s) => s.token);
  const refrescar = useRefrescar();
  const [ocupado, setOcupado] = useState(false);

  async function pedir(accion: () => Promise<unknown>) {
    setOcupado(true);
    try {
      await accion();
    } catch (e) {
      toast.error(mensajeError(e, "No se pudo completar"));
      await refrescar(`configuracion-${u.Id}`);
    } finally {
      setOcupado(false);
    }
  }
  const entrar = () => pedir(async () => {
    const r = await apiRequest<{ accessToken: string; user: Usuario }>(`/administracion/personas/${u.Id}/entrar`, { method: "POST", token });
    abrirSoporte({ token: r.accessToken, user: r.user });
  });
  async function restablecer(Que: "TELEGRAM" | "AVISOS", titulo: string, exito: string) {
    if (!(await confirmar(titulo, `${u.Nombre} podrá activarlo otra vez desde Mi perfil. Quedará anotado que usted lo hizo.`, "Sí, apagar"))) return;
    await pedir(async () => {
      await apiRequest(`/administracion/personas/${u.Id}/restablecer`, { method: "POST", token, body: { Que } });
      toast.success(exito);
      await refrescar(`configuracion-${u.Id}`);
    });
  }

  if (isLoading) return <Skeleton className="h-64 w-full rounded-xl" />;
  if (error || !data) return <Card className="p-5"><p className="text-sm text-destructive">{mensajeError(error, "No se pudo consultar su configuración")}</p></Card>;
  const { Cantidades: c, Soporte: s } = data;
  const cifras: [string, number | null][] = [["Tarjetas", data.Medios.length], ["Movimientos", c.Movimientos], ["Estados leídos", c.Estados], ["Boletas", c.Boletas]];
  const puedeEntrar = !soyYo && u.Rol !== "A" && u.Estado === "A";

  return (
    <>
      {puedeEntrar && (
        <Card role="region" aria-label="Entrar a su cuenta" className="gap-4 p-5 sm:flex-row sm:items-center xl:p-6">
          <span aria-hidden="true" className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-accent max-sm:hidden"><Eye className="size-5" /></span>
          <div className="min-w-0 flex-1">
            <h3 className="text-base font-semibold">Entrar como {u.Nombre.split(" ")[0]}</h3>
            <p className="text-sm text-muted-foreground">
              {!s.Disponible ? "Aún no disponible: falta preparar la base de datos."
                : "Podrá ver, registrar, editar y eliminar en su cuenta. Queda anotado quién entró y qué cambió."}
            </p>
          </div>
          <Button className="h-11 px-5" disabled={!s.Disponible || ocupado} onClick={() => void entrar()}>{ocupado ? <Loader2 className="animate-spin" /> : <LogIn />} Entrar a su cuenta</Button>
        </Card>
      )}
      <Card role="region" aria-label="Configuración" className="gap-5 p-5 xl:p-6">
        <div>
          <h3 className="text-base font-semibold">Configuración</h3>
          <p className="text-sm text-muted-foreground">Cómo tiene su cuenta. No muestra sus montos ni movimientos.</p>
        </div>
        <dl className="grid grid-cols-2 gap-4 text-sm sm:grid-cols-4">
          {cifras.map(([nombre, n]) => <div key={nombre}><dt className="text-muted-foreground">{nombre}</dt><dd className="mt-0.5 text-xl font-semibold tabular-nums">{n ?? "–"}</dd></div>)}
        </dl>
        <div className="grid grid-cols-1 gap-x-10 gap-y-5 border-t border-border pt-5 xl:grid-cols-2">
          <section aria-label="Conexiones" className="min-w-0">
            <h4 className="text-sm font-semibold">Conexiones y seguridad</h4>
            <ul className="mt-1 divide-y divide-border text-sm">
              <Conexion icono={Mail} nombre="Correos del banco" detalle={c.Avisos ? plural(c.Avisos, "aviso leído", "avisos leídos") : "No llega ninguno"} activa={c.Avisos === null ? null : c.Avisos > 0} />
              <Conexion icono={Send} nombre="Telegram" activa={data.Telegram} apagar={soyYo ? undefined : () => void restablecer("TELEGRAM", "¿Desconectar su Telegram?", "Telegram desconectado")} ocupado={ocupado} />
              <Conexion icono={Bell} nombre="Avisos por correo" activa={data.Correo} apagar={soyYo ? undefined : () => void restablecer("AVISOS", "¿Apagar sus avisos por correo?", "Avisos apagados")} ocupado={ocupado} />
              <Conexion icono={KeyRound} nombre="Ingresa con" detalle={data.Ingreso === "G" ? "Google" : data.Ingreso === "C" ? "Contraseña" : "Aún no ingresa"} />
              <Conexion icono={ShieldCheck} nombre="Contraseñas incorrectas" detalle={data.Fallidos === null ? "No se sabe" : data.Fallidos ? `${plural(data.Fallidos, "intento", "intentos")} en 30 días` : "Ninguna en 30 días"} />
            </ul>
          </section>
          <section aria-label="Medios de pago" className="min-w-0">
            <h4 className="text-sm font-semibold">Medios de pago</h4>
            {data.Medios.length ? (
              <ul className="mt-1 divide-y divide-border text-sm">
                {data.Medios.map((m, i) => (
                  <li key={i} className="flex min-h-14 items-center justify-between gap-3 py-2">
                    <span className="min-w-0"><span className="block truncate font-medium">{m.Banco}</span><span className="block text-xs text-muted-foreground">{TIPO[m.Tipo]}{m.SinFechas && " · falta su día de corte o de pago"}</span></span>
                    {m.Ultimos4 && <span className="shrink-0 tabular-nums">•• {m.Ultimos4}</span>}
                  </li>
                ))}
              </ul>
            ) : <p className="mt-3 text-sm text-muted-foreground">Aún no agrega ninguno.</p>}
          </section>
        </div>
        {s.Registro.length > 0 && (
          <section aria-label="Ayuda del administrador" className="border-t border-border pt-5">
            <h4 className="text-sm font-semibold">Ayuda del administrador</h4>
            <Registro lista={s.Registro} />
          </section>
        )}
      </Card>
    </>
  );
}

export function Registro({ lista }: { lista: RegistroSoporte[] }) {
  const [todos, setTodos] = useState(false);
  return (
    <>
      <ul className="mt-1 divide-y divide-border text-sm">
        {lista.slice(0, todos ? undefined : 4).map((r) => <li key={r.Id} className="flex flex-wrap justify-between gap-x-4 py-2.5"><span className="min-w-0 break-words">{queHizo(r)}</span><span className="text-muted-foreground tabular-nums">{cuando(r.Fecha)}</span></li>)}
      </ul>
      {lista.length > 4 && <Button variant="outline" className="mt-2 h-11 px-5" onClick={() => setTodos(!todos)}>{todos ? "Ver menos" : `Ver los ${lista.length}`}</Button>}
    </>
  );
}

/** `activa`: null si no se sabe; sin definir, solo informa */
function Conexion({ icono: Icono, nombre, detalle, activa, apagar, ocupado }: { icono: LucideIcon; nombre: string; detalle?: string; activa?: boolean | null; apagar?: () => void; ocupado?: boolean }) {
  return (
    <li className="flex min-h-14 items-center gap-3 py-2">
      <Icono className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      <span className="min-w-0 flex-1"><span className="block">{nombre}</span>{detalle && activa !== undefined && <span className="block text-xs text-muted-foreground">{detalle}</span>}</span>
      {activa && apagar && <Button variant="outline" className="h-11 px-4" disabled={ocupado} aria-label={`Apagar ${nombre}`} onClick={apagar}>Apagar</Button>}
      {activa === undefined ? <span className="text-right font-medium">{detalle}</span> : <Estado tono={activa ? "bien" : "neutro"}>{activa === null ? "No se sabe" : activa ? "Activo" : "Apagado"}</Estado>}
    </li>
  );
}
