"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2, LogOut, ShieldCheck } from "lucide-react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { apiRequest } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import type { Usuario } from "@/lib/types";

/* ============================================================================
   PAGINA: PERFIL
   ----------------------------------------------------------------------------
   - Muestra los datos reales del usuario autenticado (GET /api/auth/perfil).
   - Boton "Cerrar sesion": limpia la sesion y vuelve a /login.
============================================================================ */

export default function PerfilPage() {
  const { token, user, logout } = useAuth();
  const router = useRouter();

  const [perfil, setPerfil] = useState<Usuario | null>(user);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [cerrando, setCerrando] = useState(false);

  const cargar = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      setPerfil(await apiRequest<Usuario>("/auth/perfil", { token }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error al cargar el perfil");
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  async function cerrarSesion() {
    setCerrando(true);
    logout();
    toast.success("Sesion cerrada");
    router.push("/login");
  }

  const inicial = perfil?.nombre?.charAt(0).toUpperCase() ?? "U";

  return (
    <div className="mx-auto max-w-md space-y-6">
      <h1 className="text-2xl font-bold tracking-tight">Mi perfil</h1>

      {loading && !perfil ? (
        <div className="space-y-3">
          <Skeleton className="h-40 w-full rounded-xl" />
          <Skeleton className="h-12 w-full rounded-xl" />
        </div>
      ) : error ? (
        <Card className="p-6 text-center">
          <p className="text-sm text-destructive">{error}</p>
          <Button onClick={() => void cargar()} className="mt-4 h-12">
            Reintentar
          </Button>
        </Card>
      ) : (
        <>
          {/* ======= Tarjeta del usuario ======= */}
          <Card className="flex flex-col items-center gap-3 p-6 text-center">
            <span className="flex size-20 items-center justify-center rounded-full bg-primary text-3xl font-bold text-primary-foreground">
              {inicial}
            </span>
            <div>
              <p className="text-lg font-semibold">{perfil?.nombre ?? "Sin nombre"}</p>
              <p className="text-sm text-muted-foreground">{perfil?.email}</p>
            </div>
            <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <ShieldCheck className="size-3.5" />
              Sesion iniciada con JWT
            </p>
          </Card>

          {/* ======= Acciones ======= */}
          <Card className="p-4">
            <Button
              variant="destructive"
              className="h-12 w-full"
              disabled={cerrando}
              onClick={() => void cerrarSesion()}
            >
              {cerrando ? <Loader2 className="animate-spin" /> : <LogOut />}
              {cerrando ? "Cerrando..." : "Cerrar sesion"}
            </Button>
          </Card>
        </>
      )}
    </div>
  );
}