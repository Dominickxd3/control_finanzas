import { useEjemplo } from "@/lib/ejemplo-activo";
import { useVideos } from "@/lib/data";
import { soporte } from "@/lib/soporte-activo";

/** El primer video que aun debe ver. undefined: todavia no se sabe; las demas ventanas esperan */
export function useVideoPendiente() {
  const { data, isLoading } = useVideos();
  const recorrido = useEjemplo((s) => s.activo);
  if (soporte || recorrido) return null;
  if (isLoading) return undefined;
  return data?.Videos?.find((v) => !v.Visto) ?? null;
}
