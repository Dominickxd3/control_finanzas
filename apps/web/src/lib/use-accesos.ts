/* Todo lo que un administrador puede hacer con cuentas e ingresos: pregunta si hace falta, llama a la API y avisa.
   Las pantallas solo muestran datos y usan estas acciones. */
import { useState } from "react";
import type { AccesoUsuarioInput, PersonaInput } from "@cf/shared";
import { toast } from "sonner";

import { apiRequest } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { confirmar } from "@/lib/confirmar";
import { mensajeError, useRefrescar } from "@/lib/data";
import type { IngresoRegistrado, Persona } from "@/lib/types";

export type AccionesAcceso = ReturnType<typeof useAccesos>;

export function useAccesos() {
  const token = useAuth((s) => s.token);
  const refrescar = useRefrescar();
  const [ocupado, setOcupado] = useState(false);

  /** true si se guardo */
  async function pedir(ruta: string, method: "POST" | "PATCH" | "DELETE", exito: string, body?: PersonaInput | AccesoUsuarioInput) {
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
  const cambiar = (u: Persona, body: AccesoUsuarioInput, exito = "Cambios guardados") => pedir(`usuarios/${u.Id}`, "PATCH", exito, body);

  return {
    ocupado,
    crear: (datos: PersonaInput) => pedir("usuarios", "POST", `${datos.Nombre} ya puede ingresar`, datos),
    cambiar,
    aceptar: (u: Persona) => cambiar(u, { Estado: "A" }, `${u.Nombre} ya puede ingresar`),
    rechazar: async (u: Persona) =>
      (await confirmar("¿Rechazar solicitud?", `${u.Nombre} (${u.Email}) no podrá ingresar. Puede aceptarla después desde Personas.`, "Rechazar")) && cambiar(u, { Estado: "R" }, "Solicitud rechazada"),
    bloquear: async (u: Persona) =>
      (await confirmar("¿Bloquear acceso?", `Se cerrarán las sesiones de ${u.Nombre} y no podrá ingresar. Sus datos se conservan.`, "Bloquear")) && cambiar(u, { Estado: "B" }, "Acceso bloqueado"),
    eliminar: async (u: Persona) =>
      (await confirmar("¿Eliminar cuenta?", `Se borrará la cuenta de ${u.Nombre} (${u.Email}) y su historial de ingresos. No se puede deshacer.`)) && pedir(`usuarios/${u.Id}`, "DELETE", "Cuenta eliminada"),
    cerrarSesion: (a: IngresoRegistrado) => pedir(`sesiones/${a.Id}/cerrar`, "POST", "Sesión cerrada"),
    eliminarIngreso: async (a: IngresoRegistrado) =>
      (await confirmar("¿Eliminar registro?", "Este ingreso dejará de verse en el historial. No se puede deshacer.")) && pedir(`ingresos/${a.Id}`, "DELETE", "Registro eliminado"),
  };
}
