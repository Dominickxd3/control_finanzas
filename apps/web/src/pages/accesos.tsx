import { useState } from "react";
import { FileText, History, Plus, UserPlus, Users } from "lucide-react";

import { Importaciones } from "@/components/accesos/importaciones";
import { Ingresos } from "@/components/accesos/ingresos";
import { PersonaForm } from "@/components/accesos/persona-form";
import { Personas } from "@/components/accesos/personas";
import { Solicitudes } from "@/components/accesos/solicitudes";
import { Encabezado, Segmentos } from "@/components/comun";
import { PublicarVideo } from "@/components/videos";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuth } from "@/lib/auth";
import { mensajeError, useAdministracion, useRefrescar } from "@/lib/data";
import type { Persona } from "@/lib/types";
import { useAccesos } from "@/lib/use-accesos";

/* PAGINA: CONTROL DE ACCESOS (solo administrador). Reparte los datos entre sus secciones; las acciones estan en useAccesos. */

type Vista = "solicitudes" | "personas" | "ingresos" | "archivos";

export default function AccesosPage() {
  const yo = useAuth((s) => s.user?.id);
  const refrescar = useRefrescar();
  const { data, error, isLoading } = useAdministracion();
  const acciones = useAccesos();
  const [elegida, setElegida] = useState<Vista | null>(null);
  const [formulario, setFormulario] = useState<Persona | "nueva" | null>(null);

  const usuarios = data?.usuarios ?? [];
  const ingresos = data?.accesos ?? [];
  const pendientes = usuarios.filter((u) => u.Estado === "P");
  const personas = usuarios.filter((u) => u.Estado !== "P");
  const vista = elegida ?? (pendientes.length ? "solicitudes" : "personas");
  const cerrarSi = async (guardado: Promise<boolean>) => { if (await guardado) setFormulario(null); };

  return (
    <div className="flex flex-col gap-4">
      <Encabezado titulo="Control de accesos" detalle={isLoading ? "Cargando…" : error ? undefined : pendientes.length ? `${pendientes.length} solicitud${pendientes.length === 1 ? "" : "es"} por revisar` : "Sin solicitudes por revisar"}
        accion={<div className="flex flex-wrap gap-2 max-sm:*:flex-1"><PublicarVideo personas={usuarios} /><Button className="h-11 px-5" disabled={!data} onClick={() => setFormulario("nueva")}><Plus /> Nueva persona</Button></div>} />
      <Segmentos etiqueta="Sección" className="sm:self-start" valor={vista} onChange={setElegida}
        opciones={[
          { valor: "solicitudes", etiqueta: pendientes.length ? `Solicitudes (${pendientes.length})` : "Solicitudes", icono: UserPlus },
          { valor: "personas", etiqueta: "Personas", icono: Users },
          { valor: "ingresos", etiqueta: "Ingresos", icono: History },
          { valor: "archivos", etiqueta: "Archivos", icono: FileText },
        ]} />

      {isLoading ? <Skeleton className="h-64 w-full rounded-xl" /> : error ? (
        <Card className="items-center gap-3 p-6 text-center">
          <p className="text-destructive">{mensajeError(error, "No se pudo cargar")}</p>
          <Button className="h-11 px-5" onClick={() => void refrescar("administracion")}>Reintentar</Button>
        </Card>
      ) : vista === "solicitudes" ? <Solicitudes lista={pendientes} acciones={acciones} />
        : vista === "personas" ? <Personas lista={personas} ingresos={ingresos} yo={yo} acciones={acciones} onEditar={setFormulario} />
        : vista === "archivos" ? <Importaciones personas={usuarios} />
        : <Ingresos ingresos={ingresos} personas={usuarios} sesionActual={data?.sesionActual ?? null} acciones={acciones} />}

      <PersonaForm persona={formulario} soyYo={formulario !== "nueva" && formulario?.Id === yo} ocupado={acciones.ocupado} onCerrar={() => setFormulario(null)}
        onCrear={(d) => void cerrarSi(acciones.crear(d))} onCambiar={(u, d) => void cerrarSi(acciones.cambiar(u, d))} />
    </div>
  );
}
