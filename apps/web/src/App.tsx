import { lazy, Suspense, useEffect } from "react";
import { BrowserRouter, Navigate, Outlet, Route, Routes, useLocation } from "react-router";
import { motion, MotionConfig } from "motion/react";

import AppShell from "@/components/layout/AppShell";
import { SonidoAvisos } from "@/components/layout/campana";
import { Inactividad } from "@/components/inactividad";
import { Mantenimiento } from "@/components/mantenimiento";
import { ConEjemplo } from "@/components/recorrido";
import { VideoObligatorio } from "@/components/videos";
import { PedirPlan } from "@/components/plan-mensual";
import { PedirUbicacion } from "@/components/pedir-ubicacion";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useUltimaRuta } from "@/lib/borrador";
import { usePermisos } from "@/lib/permisos";
import { RequireAuth } from "@/components/auth/require-auth";
import { Confirmacion } from "@/components/ui/confirmacion";
import { useCuadricula } from "@/lib/cuadricula";
import { useSincronizarEstados } from "@/lib/estados";
import { useEventos } from "@/lib/events";
import { soporte } from "@/lib/soporte-activo";
import { RecorridoInicial } from "@/lib/recorrido";
import AuthLayout from "@/layouts/auth-layout";
import Inicio from "@/pages/inicio";
import Login from "@/pages/login";

/* Primero se descarga solo Inicio. Las demas se traen apenas la pantalla queda libre: al tocarlas ya estan */
const cargas = [() => import("@/pages/tarjetas"), () => import("@/pages/transacciones"), () => import("@/pages/ahorros"), () => import("@/pages/boletas"), () => import("@/pages/reportes"), () => import("@/pages/perfil"), () => import("@/pages/notificaciones"), () => import("@/pages/accesos")] as const;
const [Tarjetas, Transacciones, Ahorros, Boletas, Reportes, Perfil, Notificaciones, Accesos] = cargas.map((c) => lazy(c));
const Registro = lazy(() => import("@/pages/registro"));

function useAdelantarPantallas() {
  useEffect(() => {
    const traer = () => cargas.forEach((c) => void c().catch(() => undefined));
    const t = window.setTimeout(traer, 1200);
    return () => window.clearTimeout(t);
  }, []);
}

function Privado() {
  useAdelantarPantallas();
  const { pathname } = useLocation();
  useEventos();
  useSincronizarEstados();
  useCuadricula();
  useUltimaRuta(pathname);
  const { puede } = usePermisos();
  return (
    <RequireAuth>
      <ConEjemplo>
      <AppShell>
        <motion.div key={pathname} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.18 }}>
          {puede(pathname) ? <Suspense fallback={<Skeleton className="h-64 w-full rounded-xl" />}><Outlet /></Suspense> : <Card className="items-center p-10 text-center text-muted-foreground">No tiene acceso a esta sección. Pídalo al administrador.</Card>}
        </motion.div>
      </AppShell>
      </ConEjemplo>
      {/* A quien entra a la cuenta de otra persona no se le pide nada */}
      {!soporte && <><SonidoAvisos /><RecorridoInicial /><VideoObligatorio /><PedirPlan /><PedirUbicacion /></>}
      <Confirmacion />
      <Inactividad />
    </RequireAuth>
  );
}

export default function App() {
  return (
    <MotionConfig reducedMotion="user">
      <BrowserRouter>
        <Routes>
          <Route element={<Privado />}>
            <Route index element={<Inicio />} />
            <Route path="tarjetas" element={<Tarjetas />} />
            <Route path="transacciones" element={<Transacciones />} />
            <Route path="ahorros" element={<Ahorros />} />
            <Route path="boletas" element={<Boletas />} />
            <Route path="reportes" element={<Reportes />} />
            <Route path="accesos" element={<Accesos />} />
            <Route path="notificaciones" element={<Notificaciones />} />
            <Route path="perfil" element={<Perfil />} />
          </Route>
          <Route element={<AuthLayout><Suspense fallback={null}><Outlet /></Suspense></AuthLayout>}>
            <Route path="login" element={<Login />} />
            <Route path="registro" element={<Registro />} />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
      <Mantenimiento />
    </MotionConfig>
  );
}
