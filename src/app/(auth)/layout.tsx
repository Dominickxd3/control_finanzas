import { PackageOpen } from "lucide-react";

/* ============================================================================
   LAYOUT DEL GRUPO (auth)
   ----------------------------------------------------------------------------
   Pantallas de autenticacion: centradas, fondo neutro con marca arriba.
   Sin AppShell: el usuario aun no tiene sesion.
============================================================================ */

export default function AuthLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-6 bg-background px-4 py-10">
      {/* Marca */}
      <div className="flex items-center gap-2.5">
        <span className="flex size-10 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-sm">
          <PackageOpen className="size-5" aria-hidden="true" />
        </span>
        <span className="text-xl font-bold tracking-tight">
          Control<span className="text-primary">Finanzas</span>
        </span>
      </div>

      {children}
    </div>
  );
}