/* Piezas que comparten las tres secciones de Control de accesos. */
import type { ReactNode } from "react";
import { MapPin, Monitor, ShieldCheck, Smartphone } from "lucide-react";

import { Estado } from "@/components/comun";
import { Card } from "@/components/ui/card";
import type { IngresoRegistrado, Persona } from "@/lib/types";

export const cuando = (f: string) => new Date(f).toLocaleString("es-PE", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });

/** "Chrome en Windows" */
export function equipo(ua: string | null): string {
  if (!ua) return "Equipo desconocido";
  const de = (l: [RegExp, string][]) => l.find(([re]) => re.test(ua))?.[1];
  const nav = de([[/Edg/, "Edge"], [/OPR|Opera/, "Opera"], [/Firefox/, "Firefox"], [/Chrome|CriOS/, "Chrome"], [/Safari/, "Safari"]]) ?? "Navegador";
  const so = de([[/iPhone/, "iPhone"], [/iPad/, "iPad"], [/Android/, "Android"], [/Windows/, "Windows"], [/Mac OS/, "Mac"], [/Linux/, "Linux"]]);
  return so ? `${nav} en ${so}` : nav;
}

const SEMANA = 7 * 86_400_000; // lo que dura una sesion
export const sesionAbierta = (a: IngresoRegistrado) => a.Resultado === "INGRESO" && !a.CerradaEn && Date.now() - Date.parse(a.Fecha) < SEMANA;

export const RESULTADO = {
  INGRESO: ["bien", "Ingresó"], SOLICITUD: ["neutro", "Pidió acceso"], CLAVE: ["mal", "Contraseña incorrecta"], NEGADO: ["mal", "No se le dejó entrar"],
} as const;

export function Avatar({ nombre, grande }: { nombre: string; grande?: boolean }) {
  return (
    <span aria-hidden="true" className={`flex shrink-0 items-center justify-center rounded-full bg-muted font-semibold ring-1 ring-foreground/10 ${grande ? "size-14 text-lg" : "size-10 text-sm"}`}>
      {nombre.split(" ").filter(Boolean).slice(0, 2).map((p) => p[0].toUpperCase()).join("")}
    </span>
  );
}

export function EstadoPersona({ u }: { u: Persona }) {
  return (
    <>
      {u.Estado === "A" ? <Estado tono="bien">Activo</Estado> : <Estado tono="mal">{u.Estado === "B" ? "Bloqueado" : "Rechazado"}</Estado>}
      {u.Rol === "A" && <Estado tono="neutro"><ShieldCheck aria-hidden="true" /> Administrador</Estado>}
    </>
  );
}

export const Vacio = ({ children }: { children: ReactNode }) => <Card className="items-center p-10 text-center text-muted-foreground">{children}</Card>;

const SIN_PUNTO: Record<string, string> = { NO_ACEPTO: "no quiso compartirla", BLOQUEADA: "bloqueada en su navegador", NO_DISPONIBLE: "su equipo no la dio" };
function Lugar({ a }: { a: IngresoRegistrado }) {
  if (a.Latitud === null || a.Longitud === null) return <span>Sin ubicación{a.SinUbicacion && `: ${SIN_PUNTO[a.SinUbicacion] ?? ""}`}</span>;
  return (
    <a href={`https://www.google.com/maps?q=${a.Latitud},${a.Longitud}`} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center gap-1 font-medium text-foreground underline underline-offset-[3px] sm:min-h-0">
      <MapPin className="size-3.5" aria-hidden="true" /> Ver en el mapa <span className="font-normal text-muted-foreground">(± {a.PrecisionM} m)</span>
    </a>
  );
}

/** Un ingreso: quien (o que paso), desde que equipo, cuando y donde. */
export function FilaIngreso({ a, titulo, estados, children }: { a: IngresoRegistrado; titulo: string; estados?: ReactNode; children?: ReactNode }) {
  const Equipo = /iPhone|iPad|Android/.test(a.Navegador ?? "") ? Smartphone : Monitor;
  return (
    <li className="flex flex-col gap-3 py-3.5 first:pt-0 last:pb-0 sm:flex-row sm:items-center">
      <div className="flex min-w-0 flex-1 gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-muted"><Equipo className="size-[18px]" aria-hidden="true" /></span>
        <div className="min-w-0 flex-1 text-xs text-muted-foreground">
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-foreground"><strong className="max-w-full truncate font-semibold" title={titulo}>{titulo}</strong>{estados}</p>
          <p className="mt-1 break-words">{cuando(a.Fecha)} · {equipo(a.Navegador)}{a.Metodo === "G" && " · con Google"}{a.Ip && ` · IP ${a.Ip.replace(/^(\d+(?:\.\d+){3}):\d+$/, "$1")}`}</p>
          {a.Resultado === "INGRESO" && <p className="mt-1"><Lugar a={a} /></p>}
        </div>
      </div>
      {children}
    </li>
  );
}
