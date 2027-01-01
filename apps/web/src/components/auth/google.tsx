import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { apiRequest } from "@/lib/api";
import { useServicio } from "@/lib/servicio";
import { useUI } from "@/lib/ui-store";

type ApiGoogle = {
  initialize: (c: { client_id: string; callback: (r: { credential?: string }) => void }) => void;
  renderButton: (nodo: HTMLElement, opciones: Record<string, string | number>) => void;
};
const api = () => (window as unknown as { google?: { accounts?: { id?: ApiGoogle } } }).google?.accounts?.id;

let carga: Promise<ApiGoogle> | null = null;
const cargar = () =>
  (carga ??= new Promise<ApiGoogle>((ok, mal) => {
    const s = Object.assign(document.createElement("script"), { src: "https://accounts.google.com/gsi/client?hl=es", async: true });
    s.onload = () => { const g = api(); if (g) ok(g); else mal(new Error("Google no respondió")); };
    s.onerror = () => { carga = null; s.remove(); mal(new Error("Google no respondió")); };
    document.head.append(s);
  }));

/** Boton oficial de Google. Si no esta disponible, uno que lo explica. */
export function BotonGoogle({ onToken, onError }: { onToken: (token: string) => void; onError: (mensaje: string) => void }) {
  const tema = useUI((s) => s.tema);
  const nodo = useRef<HTMLDivElement>(null);
  const [clientId, setClientId] = useState<string | null>(null);
  const estado = useServicio((s) => s.estado); // al volver de un mantenimiento se pide otra vez
  const [fallo, setFallo] = useState(false);
  const recibir = useRef(onToken);
  recibir.current = onToken;

  useEffect(() => {
    apiRequest<{ google?: string | null }>("/auth/config").then((c) => setClientId(c.google ?? null)).catch(() => undefined);
  }, [estado]);
  useEffect(() => {
    if (!clientId) return;
    let activo = true;
    cargar().then((g) => {
      if (!activo || !nodo.current) return;
      g.initialize({ client_id: clientId, callback: ({ credential }) => credential && recibir.current(credential) });
      nodo.current.replaceChildren();
      g.renderButton(nodo.current, {
        type: "standard", theme: tema === "oscuro" ? "filled_black" : "outline", size: "large", shape: "pill", text: "continue_with",
        logo_alignment: "center", width: Math.min(400, nodo.current.clientWidth),
      });
    }).catch(() => activo && setFallo(true));
    return () => { activo = false; };
  }, [clientId, tema]);

  if (clientId && !fallo) return <div ref={nodo} className="flex min-h-11 w-full justify-center" />;
  return (
    <Button type="button" variant="outline" className="h-12 w-full text-base"
      onClick={() => onError(fallo ? "Google no respondió. Ingrese con su correo y contraseña." : "El ingreso con Google no está disponible. Ingrese con su correo y contraseña.")}>
      <svg viewBox="0 0 48 48" className="size-5" aria-hidden="true">
        <path fill="#4285f4" d="M45 24.5c0-1.6-.1-2.7-.4-4H24v7.5h12c-.2 2-1.5 5-4.5 7l6.9 5.3C42.6 36.500 45 31 45 24.5Z" />
        <path fill="#34a853" d="M24 46c5.900 0 10.900-2 14.500-5.300L31.600 35.400c-1.900 1.300-4.300 2.200-7.600 2.200-5.800 0-10.700-3.800-12.500-9.100l-7.100 5.500C8 41.100 15.400 46 24 46Z" />
        <path fill="#fbbc05" d="M11.500 28.500a13.600 13.600 0 0 1 0-8.900l-7.200-5.600a22 22 0 0 0 0 20l7.200-5.500Z" />
        <path fill="#ea4335" d="M24 10.400c4.100 0 6.900 1.800 8.500 3.300l6.200-6C34.900 4.100 29.900 2 24 2 15.400 2 8 6.900 4.300 14l7.200 5.600C13.300 14.200 18.200 10.400 24 10.400Z" />
      </svg>
      Continuar con Google
    </Button>
  );
}
