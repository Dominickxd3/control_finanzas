import { useAuth } from "@/lib/auth";
import { soporte } from "@/lib/soporte-activo";
import { confirmar } from "@/lib/confirmar";

/** Pregunta y cierra la sesion; RequireAuth lleva a /login. */
export async function cerrarSesion() {
  if (soporte) return useAuth.getState().logout(); // vuelve al administrador
  const si = await confirmar("¿Cerrar sesión?", "Tendrá que volver a ingresar para ver sus finanzas.", "Sí, salir");
  if (si) useAuth.getState().logout();
}
