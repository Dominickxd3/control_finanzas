import { BrowserRouter, Navigate, Outlet, Route, Routes, useLocation } from "react-router";
import { motion, MotionConfig } from "motion/react";

import AppShell from "@/components/layout/AppShell";
import { SonidoAvisos } from "@/components/layout/campana";
import { Mantenimiento } from "@/components/mantenimiento";
import { ConEjemplo } from "@/components/recorrido";
import { PedirPlan } from "@/components/plan-mensual";
import { PedirUbicacion } from "@/components/pedir-ubicacion";
import { Card } from "@/components/ui/card";
import { useUltimaRuta } from "@/lib/borrador";
import { usePermisos } from "@/lib/permisos";
import Accesos from "@/pages/accesos";
import Reportes from "@/pages/reportes";
import { RequireAuth } from "@/components/auth/require-auth";
import { Confirmacion } from "@/components/ui/confirmacion";
import { useCuadricula } from "@/lib/cuadricula";
import { useSincronizarEstados } from "@/lib/estados";
import { useEventos } from "@/lib/events";
import { soporte } from "@/lib/soporte-activo";
import { RecorridoInicial } from "@/lib/recorrido";
import AuthLayout from "@/layouts/auth-layout";
import Ahorros from "@/pages/ahorros";
import Boletas from "@/pages/boletas";
import Inicio from "@/pages/inicio";
import Login from "@/pages/login";
import Notificaciones from "@/pages/notificaciones";
import Perfil from "@/pages/perfil";
import Registro from "@/pages/registro";
import Tarjetas from "@/pages/tarjetas";
import Transacciones from "@/pages/transacciones";

function Privado() {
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
          {puede(pathname) ? <Outlet /> : <Card className="items-center p-10 text-center text-muted-foreground">No tiene acceso a esta sección. Pídalo al administrador.</Card>}
        </motion.div>
      </AppShell>
      </ConEjemplo>
      {/* A quien solo mira la cuenta de otra persona no se le pide nada */}
      {!soporte && <><SonidoAvisos /><RecorridoInicial /><PedirPlan /><PedirUbicacion /></>}
      <Confirmacion />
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
          <Route element={<AuthLayout><Outlet /></AuthLayout>}>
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
