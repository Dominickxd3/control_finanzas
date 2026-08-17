import { RequireAuth } from "@/components/auth/require-auth";
import AppShell from "@/components/layout/AppShell";

/* ============================================================================
   LAYOUT DEL GRUPO (app) - rutas protegidas
   ----------------------------------------------------------------------------
   - RequireAuth: sin sesion valida redirige a /login.
   - AppShell: sidebar shadcn (escritorio) / drawer (movil).
============================================================================ */

export default function AppLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <RequireAuth>
      <AppShell>{children}</AppShell>
    </RequireAuth>
  );
}