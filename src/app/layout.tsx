import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Toaster } from "@/components/ui/sonner";
import { AuthProvider } from "@/lib/auth-context";

/* ============================================================================
   ROOT LAYOUT (app/layout.tsx)
   ----------------------------------------------------------------------------
   Layout raiz de la aplicacion. Aqui SOLO viven las etiquetas HTML base.

   MOVIL IMPORTANTE:
   - viewport.viewportFit = "cover" habilita las variables env(safe-area-*)
     para respetar el notch de iPhone.
   - min-h-dvh en body: sin saltos al ocultarse/mostrarse la barra de URL.
   - overflow-x-hidden en body: nunca habra scroll horizontal.
   - TooltipProvider: requerido por los tooltips del shadcn Sidebar.
   - Fuentes Geist (oficial de shadcn) via next/font.
============================================================================ */

const geistSans = Geist({
  subsets: ["latin"],
  variable: "--font-sans",
});

const geistMono = Geist_Mono({
  subsets: ["latin"],
  variable: "--font-mono",
});

export const metadata: Metadata = {
  title: "ControlFinanzas - Control de gastos personales",
  description:
    "Aplicacion para el control de gastos financieros personales y metas de ahorro.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="es" className={`${geistSans.variable} ${geistMono.variable}`}>
      <body className="min-h-dvh overflow-x-hidden bg-background bg-app">
        <AuthProvider>
          <TooltipProvider delayDuration={0}>{children}</TooltipProvider>
          <Toaster richColors position="top-center" />
        </AuthProvider>
      </body>
    </html>
  );
}