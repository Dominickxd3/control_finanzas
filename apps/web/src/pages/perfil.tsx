import { useState } from "react";
import { ArrowRightLeft, ChevronRight, CreditCard, FileText, LogOut, Pencil, PiggyBank, WalletCards, type LucideIcon } from "lucide-react";
import { Link, useSearchParams } from "react-router";

import { Encabezado, Segmentos } from "@/components/comun";
import { BuzonCard } from "@/components/buzon";
import { TelegramCard } from "@/components/telegram";
import { CorreoAvisosCard } from "@/components/correo-avisos";
import { EditarNombre, PreferenciasCard, SeguridadCard } from "@/components/perfil-cuenta";
import { PlanDialog, Reparto } from "@/components/plan-mensual";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuth } from "@/lib/auth";
import { soporte } from "@/lib/soporte-activo";
import { cerrarSesion } from "@/lib/cerrar-sesion";
import { mensajeError, useBoletas, useMetas, usePerfil, usePlanMensual, useTarjetas, useRegistradas } from "@/lib/data";
import { formatDate, formatMoney } from "@/lib/format";
import { totalDescuentos } from "@cf/shared";

/* PAGINA: PERFIL - tres partes: su cuenta, lo que se conecta a ella y sus preferencias. La elegida va en la direccion: ?ver=conexiones */

type Parte = "cuenta" | "conexiones" | "preferencias";
const PARTES: { valor: Parte; etiqueta: string }[] = [{ valor: "cuenta", etiqueta: "Mi cuenta" }, { valor: "conexiones", etiqueta: "Conexiones" }, { valor: "preferencias", etiqueta: "Preferencias" }];

export default function PerfilPage() {
  const [params, setParams] = useSearchParams();
  const parte: Parte = PARTES.find((p) => p.valor === params.get("ver"))?.valor ?? "cuenta";
  const { user } = useAuth();
  const consulta = usePerfil();
  const nombre = consulta.data?.nombre ?? user?.nombre ?? "Sin nombre";
  const email = consulta.data?.email ?? user?.email ?? "Sin correo";
  const iniciales = nombre.split(" ").filter(Boolean).slice(0, 2).map((p) => p[0].toUpperCase()).join("");
  const movimientos = useRegistradas().data;
  const tarjetas = useTarjetas().data;
  const metas = useMetas().data;
  const boletas = useBoletas().data;

  return (
    <div className="flex flex-col gap-4">
      <Encabezado titulo="Mi perfil" detalle="Su cuenta, lo que está conectado a ella y sus preferencias." />
      <Segmentos etiqueta="Partes de su perfil" opciones={PARTES} valor={parte} onChange={(v) => setParams(v === "cuenta" ? {} : { ver: v }, { replace: true })} className="w-full sm:w-fit" />

      {parte === "cuenta" && <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <div className="flex min-w-0 flex-col gap-4">
        {consulta.isLoading && !user ? (
          <Skeleton className="h-80 w-full rounded-xl" />
        ) : consulta.error ? (
          <Card className="items-center p-6 text-center">
            <p className="text-destructive">{mensajeError(consulta.error, "Error al cargar el perfil")}</p>
            <Button onClick={() => void consulta.refetch()} className="h-11 px-5">Reintentar</Button>
          </Card>
        ) : (
          <Card className="entra @container gap-0 p-0">
            <div className="flex flex-wrap items-center justify-between gap-4 p-5">
              <span aria-hidden="true" className="flex size-16 shrink-0 items-center justify-center rounded-full bg-primary text-xl font-semibold text-primary-foreground">
                {iniciales}
              </span>
              <div className="min-w-0 flex-1 @max-xs:order-last @max-xs:basis-full">
                <h2 className="text-lg font-semibold break-words">{nombre}</h2>
                <p className="break-words text-muted-foreground">{email}</p>
                {consulta.data?.desde && <p className="text-sm text-muted-foreground">Cuenta creada el {formatDate(consulta.data.desde)}{consulta.data.admin && " · Administrador"}</p>}
              </div>
              {!soporte && <EditarNombre nombre={nombre} />}
            </div>
            <ul className="divide-y divide-border border-y border-border">
              <Acceso a="/transacciones" icono={ArrowRightLeft} texto="Movimientos" cantidad={movimientos?.length} />
              <Acceso a="/tarjetas" icono={CreditCard} texto="Tarjetas" cantidad={tarjetas?.length} />
              <Acceso a="/ahorros" icono={PiggyBank} texto="Metas de ahorro" cantidad={metas?.length} />
              <Acceso a="/boletas" icono={FileText} texto="Mis boletas" cantidad={boletas?.length} />
            </ul>
            <div className="p-4">
              <Button variant="destructive" className="h-11 w-full" onClick={() => void cerrarSesion()}>
                <LogOut /> Cerrar sesión
              </Button>
            </div>
          </Card>
        )}
        </div>

        <div className="flex min-w-0 flex-col gap-4">
          <PlanCard />
          <SeguridadCard email={email} />
        </div>
      </div>}
      {parte === "conexiones" && soporte && <p className="text-sm text-muted-foreground">Estas las conecta {nombre.split(" ")[0]}: al entrar con su cuenta le salen los botones para hacerlo. Aquí solo ve si ya lo hizo.</p>}
      {parte === "conexiones" && (
        <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-2 *:min-w-0">
          <BuzonCard />
          <div className="flex flex-col gap-4">
            <TelegramCard />
            <CorreoAvisosCard />
          </div>
        </div>
      )}
      {parte === "preferencias" && <div className="max-w-2xl"><PreferenciasCard /></div>}
    </div>
  );
}

function Acceso({ a, icono: Icono, texto, cantidad }: { a: string; icono: LucideIcon; texto: string; cantidad?: number }) {
  return (
    <li>
      <Link to={a} className="flex min-h-12 items-center gap-3 px-5 transition-colors outline-none hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset">
        <Icono className="size-4 text-muted-foreground" aria-hidden="true" />
        <span className="flex-1">{texto}</span>
        <span className="font-semibold tabular-nums">{cantidad ?? "–"}</span>
        <ChevronRight className="size-4 text-muted-foreground" aria-hidden="true" />
      </Link>
    </li>
  );
}

function PlanCard() {
  const { data: plan, isError } = usePlanMensual();
  const [editar, setEditar] = useState(false);
  const fijado = !!plan?.Ingreso;
  const quitado = totalDescuentos(plan?.Descuentos);
  return (
    <Card className="entra gap-4 p-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-center gap-3">
          <span aria-hidden="true" className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-accent"><WalletCards className="size-5" /></span>
          <div className="min-w-0">
            <h2 className="text-base font-semibold">Plan del mes</h2>
            <p className="text-muted-foreground tabular-nums">
              {isError ? "No disponible por ahora. Intente más tarde."
                : plan?.Ingreso ? `Recibe ${formatMoney(plan.Ingreso)} · Gasto máximo ${formatMoney(plan.Gasto ?? plan.Ingreso)}`
                : "Fije cuánto recibe y cuánto quiere gastar al mes."}
            </p>
            {plan?.DeBoletas && <p className="text-sm text-muted-foreground">{plan.DeBoletas === 1 ? "Según su boleta" : `Promedio de sus ${plan.DeBoletas} boletas`}</p>}
          </div>
        </div>
        <Button variant={fijado ? "outline" : "default"} className="h-11 px-5" disabled={!plan} onClick={() => setEditar(true)}>
          <Pencil /> {fijado ? "Cambiar" : "Fijar mi plan"}
        </Button>
      </div>
      {plan?.Sueldo && (quitado > 0 || plan.IngresoMes || plan.Boleta) ? (
        <dl className="flex flex-col gap-1.5 text-sm tabular-nums [&>div]:flex [&>div]:justify-between [&>div]:gap-3">
          <div><dt className="text-muted-foreground">Sueldo</dt><dd>{formatMoney(plan.Sueldo)}</dd></div>
          {plan.Descuentos?.map((d, i) => (
            <div key={i}><dt className="min-w-0 truncate text-muted-foreground">{d.Nombre}</dt><dd className="shrink-0 text-destructive">-{formatMoney(d.Monto)}</dd></div>
          ))}
          <div className="border-t border-border pt-1.5 font-semibold"><dt>Neto al mes</dt><dd>{formatMoney(plan.Sueldo - quitado)}</dd></div>
          {plan.Boleta ? <div><dt className="text-muted-foreground">Este mes, según su boleta</dt><dd className="font-semibold">{formatMoney(plan.Boleta)}</dd></div>
            : plan.IngresoMes ? <div><dt className="text-muted-foreground">Recibido solo este mes</dt><dd className="font-semibold">{formatMoney(plan.IngresoMes)}</dd></div> : null}
        </dl>
      ) : null}
      {plan?.Ingreso && <Reparto ingreso={plan.Ingreso} gasto={plan.Gasto ?? 0} />}
      <PlanDialog open={editar} onOpenChange={setEditar} actual={plan} />
    </Card>
  );
}
