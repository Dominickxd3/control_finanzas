/* Tiempo real (SSE). Se usa fetch y no EventSource para enviar el token en el
   header Authorization y no en la URL. */
import { useEffect } from "react";
import { toast } from "sonner";
import { API_URL } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { queryClient } from "@/lib/query";
import { comprobarServicio, useServicio } from "@/lib/servicio";

/** Una boleta tambien cambia el ingreso del mes y el plan */
const RELACIONADOS: Record<string, string[]> = { boletas: ["transacciones", "plan-mensual"] };

/** Separa los mensajes completos de un flujo SSE; devuelve lo que quede a medias. */
export function leerSSE(buffer: string): { recursos: string[]; resto: string } {
  const bloques = buffer.split("\n\n");
  const resto = bloques.pop() ?? "";
  const recursos: string[] = [];
  for (const bloque of bloques) {
    const data = bloque
      .split("\n")
      .filter((l) => l.startsWith("data:"))
      .map((l) => l.slice(5).trim())
      .join("");
    try {
      const { recurso } = JSON.parse(data) as { recurso?: string };
      if (recurso) recursos.push(recurso);
    } catch {
      // latidos o mensajes sin JSON
    }
  }
  return { recursos, resto };
}

/** Sin datos por mas de este tiempo la conexion esta muerta (el servidor late cada 25 s) */
const SILENCIO_MS = 60_000;
/** Si en este tiempo no llega ni el primer latido, algo en el camino retiene los avisos: se pregunta cada tanto */
const RETENIDO_MS = 8000;
const CADA_MS = 15_000;
const ESPERAS = [1000, 2000, 5000, 10_000];
const AVISO = "conexion";

export function useEventos() {
  const token = useAuth((s) => s.token);
  useEffect(() => {
    if (!token) return;
    const fin = new AbortController();
    let intento = new AbortController();
    let fallos = 0;
    let avisado = false;
    let antes = false;
    let despertar = () => {};

    function avisarCorte() {
      avisado = true;
      if (navigator.onLine) return void comprobarServicio(); // si esta detenido, se ve la pantalla de mantenimiento
      toast.loading("Sin internet. Reconectando…", {
        id: AVISO, duration: Infinity, description: "Lo que está escribiendo se conserva.",
      });
    }
    function conectado() {
      if (antes || fallos) void queryClient.invalidateQueries(); // pudo haber cambios mientras tanto
      antes = true;
      if (avisado) toast.success("Conexión recuperada", { id: AVISO, duration: 4000, description: "Sus datos están al día." });
      fallos = 0;
      avisado = false;
    }

    /** Devuelve false si ya no hay que insistir. */
    async function escuchar(): Promise<boolean> {
      intento = new AbortController();
      const cortar = () => intento.abort();
      let vigia = window.setTimeout(cortar, SILENCIO_MS);
      let sondeo = 0;
      const retenido = window.setTimeout(() => {
        sondeo = window.setInterval(() => { if (document.visibilityState === "visible" && navigator.onLine) void queryClient.invalidateQueries(); }, CADA_MS);
      }, RETENIDO_MS);
      const enVivo = () => { window.clearTimeout(retenido); window.clearInterval(sondeo); };
      try {
        const res = await fetch(`${API_URL}/events`, { headers: { Authorization: `Bearer ${token}` }, signal: intento.signal });
        if (res.status === 401) {
          void queryClient.invalidateQueries({ queryKey: ["perfil"] }); // la sesion se cerro: lleva al ingreso
          return false;
        }
        if (!res.ok || !res.body) throw new Error("sin flujo");
        conectado();
        const lector = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        for (;;) {
          const { value, done } = await lector.read();
          if (done) break;
          enVivo();
          window.clearTimeout(vigia);
          vigia = window.setTimeout(cortar, SILENCIO_MS);
          const leido = leerSSE(buffer + decoder.decode(value, { stream: true }).replace(/\r/g, ""));
          buffer = leido.resto;
          for (const r of leido.recursos.flatMap((x) => [x, ...(RELACIONADOS[x] ?? [])])) void queryClient.invalidateQueries({ queryKey: [r] });
        }
      } catch {
        fallos++;
      } finally {
        enVivo();
        window.clearTimeout(vigia);
      }
      return true;
    }

    async function mantener() {
      while (!fin.signal.aborted && (await escuchar()) && !fin.signal.aborted) {
        if (fallos >= 2 || !navigator.onLine) avisarCorte();
        const espera = fallos ? ESPERAS[Math.min(fallos, ESPERAS.length) - 1] : 5000;
        await new Promise<void>((listo) => {
          const t = window.setTimeout(listo, espera);
          despertar = () => { window.clearTimeout(t); listo(); };
        });
      }
    }

    const sinInternet = () => { avisarCorte(); intento.abort(); };
    const alVolver = () => despertar();
    const alMirar = () => document.visibilityState === "visible" && despertar();
    window.addEventListener("offline", sinInternet);
    window.addEventListener("online", alVolver);
    document.addEventListener("visibilitychange", alMirar);
    const alReanudar = useServicio.subscribe((s) => s.estado === "activo" && despertar());
    void mantener();
    return () => {
      alReanudar();
      fin.abort();
      intento.abort();
      despertar();
      toast.dismiss(AVISO);
      window.removeEventListener("offline", sinInternet);
      window.removeEventListener("online", alVolver);
      document.removeEventListener("visibilitychange", alMirar);
    };
  }, [token]);
}
