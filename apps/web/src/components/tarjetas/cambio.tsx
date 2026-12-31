import { useState, type FormEvent } from "react";
import { cambioTarjetaSchema } from "@cf/shared";
import { toast } from "sonner";

import { CampoSugerencias } from "@/components/campo-sugerencias";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { apiRequest } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { aliasSinBanco, bancoDe, disenoTarjeta, nombreTarjeta } from "@/lib/bancos";
import { confirmar } from "@/lib/confirmar";
import { mensajeError, useRefrescar } from "@/lib/data";
import { formatDate, toDateInputValue } from "@/lib/format";
import type { Tarjeta } from "@/lib/types";
import { validar } from "@/lib/validar";

const fondo = (banco: string, alias: string, tipo: Tarjeta["Tipo"]) => `linear-gradient(115deg, ${disenoTarjeta(banco, alias, tipo).fondo.join(", ")})`;

/** El banco cambio el plastico: la tarjeta sigue con sus gastos, cuotas y pagos, y recuerda como era antes. */
export function CambioTarjeta({ tarjeta, onCerrar }: { tarjeta: Tarjeta | null; onCerrar: () => void }) {
  return (
    <Dialog open={!!tarjeta} onOpenChange={(v) => !v && onCerrar()}>
      <DialogContent className="max-h-seguro overflow-y-auto sm:max-w-lg"
        onEscapeKeyDown={(e) => { if (document.querySelector('[role="combobox"][aria-expanded="true"]')) e.preventDefault(); }}>
        {tarjeta && <Formulario key={tarjeta.Id} t={tarjeta} onCerrar={onCerrar} />}
      </DialogContent>
    </Dialog>
  );
}

function Formulario({ t, onCerrar }: { t: Tarjeta; onCerrar: () => void }) {
  const token = useAuth((s) => s.token);
  const refrescar = useRefrescar();
  const hoy = toDateInputValue(new Date());
  const [form, setForm] = useState({ Alias: "", Ultimos4: "", Fecha: hoy, Marca: t.Marca ?? "", LineaCredito: String(t.LineaCredito ?? ""), DiaCorte: String(t.DiaCorte ?? ""), DiaPago: String(t.DiaPago ?? "") });
  const [guardando, setGuardando] = useState(false);
  const campo = (k: keyof typeof form) => ({ id: `cambio-${k}`, value: form[k], onChange: (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value })) });
  const productos = (bancoDe(t.Banco)?.productos ?? []).filter((p) => (p.tipo ?? "C") === t.Tipo).map((p) => ({ texto: p.nombre, muestra: fondo(t.Banco, p.nombre, t.Tipo), marca: p.marca }));

  async function guardar(e: FormEvent) {
    e.preventDefault();
    const numero = (v: string) => (v === "" ? undefined : Number(v));
    const datos = validar(cambioTarjetaSchema, { ...form, Alias: form.Alias.toUpperCase(), Marca: form.Marca || undefined, LineaCredito: numero(form.LineaCredito), DiaCorte: numero(form.DiaCorte), DiaPago: numero(form.DiaPago) });
    if (!datos) return;
    setGuardando(true);
    try {
      await apiRequest(`/tarjetas/${t.Id}/cambios`, { method: "POST", token, body: datos });
      await refrescar("tarjetas");
      toast.success("Tarjeta cambiada", { description: "Sus gastos, cuotas y pagos siguen aquí." });
      onCerrar();
    } catch (err) {
      toast.error(mensajeError(err, "No se pudo guardar"));
    } finally {
      setGuardando(false);
    }
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>Me cambiaron la tarjeta</DialogTitle>
        <DialogDescription>Ponga los datos de la nueva. Los gastos, cuotas y pagos de {nombreTarjeta(t)} se quedan con ella.</DialogDescription>
      </DialogHeader>
      <form onSubmit={(e) => void guardar(e)} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="cambio-Alias">Tarjeta nueva</Label>
          <CampoSugerencias id="cambio-Alias" value={form.Alias} opciones={productos} onEscribir={(Alias) => setForm((f) => ({ ...f, Alias }))} onElegir={(p) => setForm((f) => ({ ...f, Marca: p.marca ?? f.Marca }))} required minLength={2} maxLength={60} autoCapitalize="characters" placeholder="Escoja o escriba" className="uppercase placeholder:normal-case" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="cambio-Ultimos4">Sus últimos 4 dígitos</Label>
          <Input {...campo("Ultimos4")} required inputMode="numeric" pattern="\d{4}" maxLength={4} autoComplete="off" className="h-11" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="cambio-Fecha">Día del cambio</Label>
          <Input {...campo("Fecha")} type="date" required max={hoy} className="h-11" />
        </div>
        {t.Tipo === "C" && (
          <>
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="cambio-LineaCredito">Línea de crédito</Label>
              <Input {...campo("LineaCredito")} type="number" min="0" step="0.01" className="h-11" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="cambio-DiaCorte">Día de corte</Label>
              <Input {...campo("DiaCorte")} type="number" min="1" max="31" className="h-11" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="cambio-DiaPago">Día de pago</Label>
              <Input {...campo("DiaPago")} type="number" min="1" max="31" className="h-11" />
            </div>
          </>
        )}
        <Button type="button" variant="outline" disabled={guardando} className="h-11 max-sm:order-last" onClick={onCerrar}>Cancelar</Button>
        <Button type="submit" disabled={guardando} className="h-11">{guardando ? "Guardando..." : "Guardar cambio"}</Button>
      </form>
    </>
  );
}

/** Que tarjetas fue, de la de ahora a la primera. */
export function HistorialTarjeta({ t }: { t: Tarjeta }) {
  const token = useAuth((s) => s.token);
  const refrescar = useRefrescar();
  const cambios = t.Cambios ?? []; // del mas reciente al mas antiguo
  if (!cambios.length) return null;
  const [ultimo] = cambios;

  async function deshacer() {
    if (!(await confirmar("¿Deshacer el cambio?", `Volverá a ser ${aliasSinBanco(t.Banco, ultimo.Alias)} •• ${ultimo.Ultimos4}. Sus gastos no cambian.`, "Deshacer"))) return;
    try {
      await apiRequest(`/tarjetas/${t.Id}/cambios/${ultimo.Id}`, { method: "DELETE", token });
      await refrescar("tarjetas");
      toast.success("Cambio deshecho");
    } catch (err) {
      toast.error(mensajeError(err, "No se pudo deshacer"));
    }
  }

  const filas = [
    { Id: 0, Alias: t.Alias, Ultimos4: t.Ultimos4, cuando: `Desde el ${formatDate(ultimo.Hasta)}` },
    ...cambios.map((c, i) => ({ ...c, cuando: cambios[i + 1] ? `Del ${formatDate(cambios[i + 1].Hasta)} al ${formatDate(c.Hasta)}` : `Hasta el ${formatDate(c.Hasta)}` })),
  ];
  return (
    <section aria-labelledby="historial-tarjeta" className="border-t border-border pt-4">
      <div className="flex min-h-11 items-center justify-between gap-3">
        <h3 id="historial-tarjeta" className="font-semibold">Historial de esta tarjeta</h3>
        <Button variant="ghost" className="h-11 px-3" onClick={() => void deshacer()}>Deshacer</Button>
      </div>
      <ol className="mt-1 space-y-3">
        {filas.map((f) => (
          <li key={f.Id} className="flex items-center gap-3">
            <span aria-hidden="true" className="h-7 w-11 shrink-0 rounded-md border border-border" style={{ backgroundImage: fondo(t.Banco, f.Alias, t.Tipo) }} />
            <div className="min-w-0">
              <p className="truncate font-medium">{aliasSinBanco(t.Banco, f.Alias)} •• {f.Ultimos4}</p>
              <p className="text-sm text-muted-foreground">{f.cuando}{f.Id === 0 && " · Actual"}</p>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
