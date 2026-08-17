"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { useAuth } from "@/lib/auth-context";

/* ============================================================================
   REQUIRE AUTH - barrera de rutas protegidas
   ----------------------------------------------------------------------------
   - Sin token: redirige a /login en cuanto el cliente hidrata.
   - Mientras tanto (o sin token) muestra un spinner a pantalla completa
     para evitar parpadeos de contenido no autorizado.
============================================================================ */

export function RequireAuth({ children }: { children: React.ReactNode }) {
  const { token } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!token) router.replace("/login");
  }, [token, router]);

  if (!token) {
    return (
      <div className="flex min-h-dvh items-center justify-center">
        <Loader2 className="size-8 animate-spin text-primary" aria-label="Cargando" />
      </div>
    );
  }

  return <>{children}</>;
}