import { useEffect, useState } from "react";
import { Check, ChevronRight, Circle, Play } from "lucide-react";
import { useNavigate } from "react-router";

import { PlanDialog } from "@/components/plan-mensual";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useAuth } from "@/lib/auth";
import { useBuzon, usePlanMensual, useTarjetas, useTransacciones } from "@/lib/data";
import { useEjemplo } from "@/lib/ejemplo-activo";
import { usePermisos } from "@/lib/permisos";
import { verRecorrido } from "@/lib/recorrido";
import { useUI } from "@/lib/ui-store";

/** Lista de bienvenida: sale a quien entra sin tarjetas ni movimientos, hasta que la completa o la oculta. */
export function PrimerosPasos({ onRegistrar }: { onRegistrar: () => void }) {
  const id = useAuth((s) => s.user?.id) ?? 0;
  const estado = useUI((s) => s.primerosPasos[id]);
  const marcar = useUI((s) => s.setPrimerosPasos);
  const { data: transacciones } = useTransacciones();
  const { data: tarjetas } = useTarjetas();
  const { data: plan } = usePlanMensual();
  const { data: buzon } = useBuzon();
  const { puede } = usePermisos();
  const ejemplo = useEjemplo((s) => s.activo); // en el recorrido no es su lista
  const navigate = useNavigate();
  const [fijarPlan, setFijarPlan] = useState(false);

  const nuevo = transacciones?.length === 0 && tarjetas?.length === 0;
  useEffect(() => {
    if (nuevo && !estado) marcar(id, "ver");
  }, [nuevo, estado, id, marcar]);

  if (ejemplo || estado !== "ver" || !transacciones || !tarjetas || !plan) return null;
  const pasos = [
    { titulo: "Fije su plan del mes", hecho: !!plan.Ingreso, abrir: () => setFijarPlan(true) },
    ...(puede("/tarjetas") ? [{ titulo: "Agregue su tarjeta", hecho: tarjetas.length > 0, abrir: () => void navigate("/tarjetas") }] : []),
    ...(puede("/transacciones") ? [{ titulo: "Registre su primer gasto", hecho: transacciones.some((t) => t.categoria?.Tipo === "G"), abrir: onRegistrar }] : []),
    ...(buzon?.Disponible ? [{ titulo: "Vincule su correo", hecho: buzon.Movimientos.length > 0, abrir: () => void navigate("/perfil?ver=conexiones") }] : []),
  ];
  const hechos = pasos.filter((p) => p.hecho).length;
  if (hechos === pasos.length) return null;

  return (
    <Card role="region" aria-labelledby="primeros-pasos" className="entra gap-3 p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id="primeros-pasos" className="text-base font-semibold">Primeros pasos</h2>
          <p className="text-sm text-muted-foreground">{hechos} de {pasos.length} listos</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" className="h-11 px-4" onClick={verRecorrido}><Play /> Ver recorrido</Button>
          <Button variant="outline" className="h-11 px-4" onClick={() => marcar(id, "oculto")}>Ocultar</Button>
        </div>
      </div>
      <ol className="divide-y divide-border">
        {pasos.map(({ titulo, hecho, abrir }) => (
          <li key={titulo}>
            {hecho ? (
              <p className="flex min-h-12 items-center gap-3 text-muted-foreground"><Check className="size-5 shrink-0" aria-hidden="true" /> {titulo}<span className="sr-only">: listo</span></p>
            ) : (
              <button type="button" onClick={abrir} className="flex min-h-12 w-full items-center gap-3 rounded-lg text-left font-medium outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring">
                <Circle className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
                <span className="min-w-0 flex-1">{titulo}</span>
                <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              </button>
            )}
          </li>
        ))}
      </ol>
      <PlanDialog open={fijarPlan} onOpenChange={setFijarPlan} actual={plan} />
    </Card>
  );
}
