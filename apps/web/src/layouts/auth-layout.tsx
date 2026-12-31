import type { ReactNode } from "react";
import { Ilustracion } from "@/components/auth/ilustracion";
import { Nombre, Simbolo } from "@/components/logo";

/** Acceso como en RutasGP: formulario a la izquierda e ilustracion a la derecha (desde 1024 px). */
export default function AuthLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <main className="grid min-h-dvh bg-background lg:h-dvh lg:grid-cols-2">
      <section className="flex min-w-0 flex-col pt-[calc(2rem+env(safe-area-inset-top))] pr-[max(1.5rem,env(safe-area-inset-right))] pb-[calc(1.25rem+env(safe-area-inset-bottom))] pl-[max(1.5rem,env(safe-area-inset-left))] lg:overflow-y-auto">
        <div className="mb-6 flex items-center gap-3">
          <Simbolo className="size-12 shrink-0" />
          <p className="flex flex-col">
            <Nombre className="text-2xl leading-tight tracking-tight" />
            <span className="text-xs text-muted-foreground">Tu dinero, bajo control</span>
          </p>
        </div>
        <div className="m-auto flex w-full justify-center">{children}</div>
      </section>
      <section className="my-4 mr-4 hidden min-h-0 rounded-3xl border border-border bg-muted p-6 lg:block">
        <Ilustracion />
      </section>
    </main>
  );
}
