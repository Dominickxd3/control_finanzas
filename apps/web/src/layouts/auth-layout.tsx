import type { ReactNode } from "react";
import { TrendingUp } from "lucide-react";
import { Ilustracion } from "@/components/auth/ilustracion";

/** Acceso como en RutasGP: formulario a la izquierda e ilustracion a la derecha (desde 1024 px). */
export default function AuthLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <main className="grid min-h-dvh bg-background lg:h-dvh lg:grid-cols-2">
      <section className="flex min-w-0 flex-col pt-[calc(2rem+env(safe-area-inset-top))] pr-[max(1.5rem,env(safe-area-inset-right))] pb-[calc(1.25rem+env(safe-area-inset-bottom))] pl-[max(1.5rem,env(safe-area-inset-left))] lg:overflow-y-auto">
        <div className="mb-6 flex items-center gap-3">
          <span className="flex size-11 items-center justify-center rounded-xl bg-primary text-primary-foreground">
            <TrendingUp className="size-6" aria-hidden="true" />
          </span>
          <span className="text-2xl tracking-tight">Control<strong>Finanzas</strong></span>
        </div>
        <div className="m-auto flex w-full justify-center">{children}</div>
      </section>
      <section className="my-4 mr-4 hidden min-h-0 rounded-3xl border border-border bg-muted p-6 lg:block">
        <Ilustracion />
      </section>
    </main>
  );
}
