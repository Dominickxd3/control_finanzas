import type { FormEvent } from "react";
import { MODULOS, type AccesoUsuarioInput, type Modulo, type PersonaInput } from "@cf/shared";
import { Loader2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { Persona } from "@/lib/types";

type Props = {
  /** null: cerrado; "nueva": crear */
  persona: Persona | "nueva" | null;
  /** Lo propio: solo nombre y correo, para no quedarse sin acceso */
  soyYo: boolean;
  ocupado: boolean;
  onCerrar: () => void;
  onCrear: (d: PersonaInput) => void;
  onCambiar: (u: Persona, d: AccesoUsuarioInput) => void;
};

export function PersonaForm({ persona, soyYo, ocupado, onCerrar, onCrear, onCambiar }: Props) {
  const u = persona === "nueva" ? null : persona;

  function guardar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const texto = (campo: string) => String(f.get(campo) ?? "").trim();
    const datos = { Nombre: texto("Nombre"), Email: texto("Email") };
    if (u && soyYo) return onCambiar(u, datos);
    const Password = String(f.get("Password") ?? "");
    const permisos = { Rol: f.has("admin") ? "A" : "U", Bloqueados: (Object.keys(MODULOS) as Modulo[]).filter((m) => !f.has(m)) } as const;
    if (u) onCambiar(u, { ...datos, ...permisos, ...(Password ? { Password } : {}) });
    else onCrear({ ...datos, ...permisos, Password });
  }

  return (
    <Dialog open={!!persona} onOpenChange={(a) => !a && onCerrar()}>
      <DialogContent className="max-h-seguro overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{u ? "Editar persona" : "Nueva persona"}</DialogTitle>
          <DialogDescription>{!u ? "Podrá ingresar de inmediato con este correo y contraseña." : soyYo ? "Su propio acceso no se cambia aquí, para que siempre quede un administrador." : "Cada persona solo ve sus propios datos."}</DialogDescription>
        </DialogHeader>
        {persona && (
          <form key={u?.Id ?? "nueva"} onSubmit={guardar} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Campo id="Nombre" etiqueta="Nombre" defaultValue={u?.Nombre} required minLength={2} maxLength={100} />
            <Campo id="Email" etiqueta="Correo" type="email" defaultValue={u?.Email} required maxLength={255} />
            {!soyYo && (
              <>
                <div className="sm:col-span-2">
                  <Campo id="Password" etiqueta={u ? "Nueva contraseña (opcional)" : "Contraseña"} type="password" autoComplete="new-password" required={!u} minLength={8} maxLength={200} />
                  <p className="mt-1.5 text-xs text-muted-foreground">{u ? "Si la cambia, se cierran sus sesiones abiertas." : "Mínimo 6 caracteres. Désela usted a la persona."}</p>
                </div>
                <fieldset className="sm:col-span-2">
                  <legend className="mb-1 text-sm font-semibold">Módulos que puede usar</legend>
                  <div className="grid grid-cols-1 sm:grid-cols-2">
                    {(Object.entries(MODULOS) as [Modulo, string][]).map(([m, nombre]) => <Marca key={m} name={m} texto={nombre} marcada={!u?.Bloqueados.includes(m)} />)}
                  </div>
                </fieldset>
                <div className="border-t border-border pt-2 sm:col-span-2">
                  <Marca name="admin" texto="Administrador: acepta solicitudes y cambia accesos" marcada={u?.Rol === "A"} />
                </div>
              </>
            )}
            <DialogFooter className="flex-row gap-2 sm:col-span-2">
              <Button type="button" variant="outline" className="h-11 flex-1" onClick={onCerrar}>Cancelar</Button>
              <Button type="submit" className="h-11 flex-1" disabled={ocupado}>{ocupado && <Loader2 className="animate-spin" />} {u ? "Guardar" : "Crear persona"}</Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

function Campo({ id, etiqueta, ...props }: { id: string; etiqueta: string } & React.ComponentProps<typeof Input>) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <Label htmlFor={id}>{etiqueta}</Label>
      <Input id={id} name={id} autoComplete="off" className="h-11" {...props} />
    </div>
  );
}

function Marca({ name, texto, marcada }: { name: string; texto: string; marcada: boolean }) {
  return (
    <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm">
      <input type="checkbox" name={name} defaultChecked={marcada} className="size-5 shrink-0 accent-primary" /> {texto}
    </label>
  );
}
