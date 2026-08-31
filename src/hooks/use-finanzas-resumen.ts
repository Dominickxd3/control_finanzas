"use client";

import { useCallback, useEffect, useState } from "react";
import { getResumenFinanciero } from "@/lib/finanzas";
import type { ResumenFinanciero } from "@/lib/types";

/* ============================================================================
   HOOK: RESUMEN DEL COPILOTO
   ----------------------------------------------------------------------------
   Encapsula la carga, el estado y el refresco del resumen financiero para
   reutilizarlo en cualquier pantalla (dashboard, etc.) sin duplicar lógica.
============================================================================ */

export function useFinanzasResumen(token: string | null) {
  const [resumen, setResumen] = useState<ResumenFinanciero | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const cargar = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      setResumen(await getResumenFinanciero(token));
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo cargar el resumen");
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  return { resumen, loading, error, refrescar: cargar };
}