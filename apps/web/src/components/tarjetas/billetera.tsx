/* Billeteras digitales: su saldo y la ventana para agregarlas o editarlas. */
import { useId, useState, type FormEvent } from "react";
import { recargaSchema, saldoBilletera, tarjetaSchema } from "@cf/shared";
import { Loader2, Plus } from "lucide-react";
import { toast } from "sonner";

import { CampoMonto } from "@/components/campo-monto";
import { CampoSugerencias } from "@/components/campo-sugerencias";
import { MiniTarjeta } from "@/components/tarjetas/cara";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { apiRequest } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { normalizar, nombreTarjeta } from "@/lib/bancos";
import { mensajeError, useRefrescar, useTransacciones } from "@/lib/data";
import { formatMoney } from "@/lib/format";
import { BILLETERAS } from "@/lib/billeteras";
import type { Tarjeta } from "@/lib/types";
import { validar } from "@/lib/validar";

/** Envia a la API, avisa y actualiza. true si se guardo. */
function useGuardar() {
  const token = useAuth((s) => s.token);
  const refrescar = useRefrescar();
  const [guardando, setGuardando] = useState(false);
  async function guardar(ruta: string, method: "POST" | "PUT", body: object, exito: string, detalle: string) {
    setGuardando(true);
    try {
      await apiRequest(ruta, { method, token, body });
      await refrescar("tarjetas");
      toast.success(exito, { description: detalle });
      return true;
    } catch (e) {
      toast.error(mensajeError(e, "No se pudo guardar"));
      return false;
    } finally {
      setGuardando(false);
    }
  }
  return { guardando, guardar };
}

/** Cuanto queda en la billetera o de que tarjeta sale el dinero. */
export function SaldoBilletera({ t, tarjetas, onEdit }: { t: Tarjeta; tarjetas: Tarjeta[]; onEdit: (t: Tarjeta) => void }) {
  const { data: movimientos } = useTransacciones();
  const { guardando, guardar } = useGuardar();
  const [abierto, setAbierto] = useState(false);
  const [monto, setMonto] = useState("");
  const id = useId();
  if (!movimientos) return null;
  const vinculada = tarjetas.find((x) => x.Id === t.VinculadaId);
  const { gastado, saldo } = saldoBilletera(t, movimientos);

  async function recargar(e: FormEvent) {
    e.preventDefault();
    const datos = validar(recargaSchema, { Monto: Number(monto) });
    if (datos && (await guardar(`/tarjetas/${t.Id}/recargar`, "POST", datos, "Saldo agregado", `${nombreTarjeta(t)} · ${formatMoney(datos.Monto)}. No cuenta como gasto ni como ingreso.`))) {
      setAbierto(false);
      setMonto("");
    }
  }

  return (
    <Card role="region" aria-label="Saldo de la billetera" className="gap-3 p-5 xl:p-6">
      {vinculada ? (
        <>
          <h3 className="text-base font-semibold">El dinero sale de</h3>
          <div className="flex items-center gap-3">
            <MiniTarjeta t={vinculada} />
            <div className="min-w-0">
              <p className="truncate font-medium">{nombreTarjeta(vinculada)}</p>
              <p className="text-sm text-muted-foreground">{vinculada.Tipo === "C" ? "Lo que pague con esta billetera se suma a lo que debe de esa tarjeta." : "Cada gasto se registra una sola vez."}</p>
            </div>
          </div>
        </>
      ) : saldo === null ? (
        <>
          <h3 className="text-base font-semibold">Saldo sin anotar</h3>
          <p className="text-sm text-muted-foreground">Anote cuánto tiene hoy y la app irá restando cada gasto que registre con esta billetera.</p>
          <Button variant="outline" className="h-11 self-start px-5 max-sm:w-full" onClick={() => onEdit(t)}>Anotar saldo</Button>
        </>
      ) : (
        <>
          <h3 className="text-base font-semibold">Saldo disponible</h3>
          <p className={`text-4xl font-semibold tracking-tight whitespace-nowrap tabular-nums ${saldo < 0 ? "text-destructive" : ""}`}>{formatMoney(saldo)}</p>
          <p className="text-sm text-muted-foreground">{saldo < 0 ? "Registró más gastos que saldo. Agregue lo que recargó o recibió." : gastado > 0 ? `Ya se restaron ${formatMoney(gastado)} de gastos registrados.` : "Se irá restando con cada gasto que registre."}</p>
          {abierto ? (
            <form onSubmit={(e) => void recargar(e)} className="flex flex-col gap-2 sm:max-w-md">
              <Label htmlFor={id}>¿Cuánto recargó o recibió?</Label>
              <CampoMonto id={id} autoFocus required value={monto} onChange={(e) => setMonto(e.target.value)} />
              <div className="flex gap-2">
                <Button type="button" variant="outline" className="h-11 flex-1" onClick={() => setAbierto(false)}>Cancelar</Button>
                <Button type="submit" className="h-11 flex-1" disabled={guardando}>{guardando && <Loader2 className="animate-spin" />} Agregar</Button>
              </div>
            </form>
          ) : <Button variant="outline" className="h-11 self-start px-5 max-sm:w-full" onClick={() => setAbierto(true)}><Plus /> Agregar saldo</Button>}
        </>
      )}
    </Card>
  );
}

const OPCIONES = BILLETERAS.map((b) => ({ texto: b.nombre, icono: b.icono }));
const PROPIO = "";

type Props = { /** null: cerrada; "nueva": crear */ billetera: Tarjeta | "nueva" | null; tarjetas: Tarjeta[]; onCerrar: () => void };

export function BilleteraForm({ billetera, tarjetas, onCerrar }: Props) {
  return (
    <Dialog open={!!billetera} onOpenChange={(a) => !a && onCerrar()}>
      <DialogContent className="max-h-seguro overflow-y-auto sm:max-w-lg"
        // Escape cierra primero la lista y despues la ventana
        onEscapeKeyDown={(e) => { if (document.querySelector('[role="combobox"][aria-expanded="true"]')) e.preventDefault(); }}>
        <DialogHeader>
          <DialogTitle>{billetera === "nueva" ? "Agregar billetera" : "Editar billetera"}</DialogTitle>
          <DialogDescription>No pide su número, clave ni acceso: usted registra lo que paga con ella.</DialogDescription>
        </DialogHeader>
        {billetera && <Formulario key={billetera === "nueva" ? 0 : billetera.Id} actual={billetera === "nueva" ? null : billetera} tarjetas={tarjetas} onCerrar={onCerrar} />}
      </DialogContent>
    </Dialog>
  );
}

function Formulario({ actual, tarjetas, onCerrar }: { actual: Tarjeta | null; tarjetas: Tarjeta[]; onCerrar: () => void }) {
  const { data: movimientos = [] } = useTransacciones();
  const { guardando, guardar } = useGuardar();
  const { gastado, saldo } = actual ? saldoBilletera(actual, movimientos) : { gastado: 0, saldo: null };
  const [nombre, setNombre] = useState(actual?.Banco ?? "");
  const [alias, setAlias] = useState(actual && normalizar(actual.Alias) !== normalizar(actual.Banco) ? actual.Alias : "");
  const [origen, setOrigen] = useState(String(actual?.VinculadaId ?? PROPIO));
  const [monto, setMonto] = useState(saldo === null ? "" : String(Math.max(0, saldo)));
  const conNumero = tarjetas.filter((t) => t.Tipo !== "B");

  async function enviar(e: FormEvent) {
    e.preventDefault();
    const datos = validar(tarjetaSchema, {
      Banco: nombre, Alias: (alias.trim() || nombre).toUpperCase(), Tipo: "B", Moneda: "PEN",
      ...(origen !== PROPIO ? { VinculadaId: Number(origen) }
        // Se guarda lo puesto en total: el saldo de hoy mas lo que ya se gasto con ella
        : monto !== "" ? { Fondos: Math.round((Number(monto) + gastado) * 100) / 100 } : {}),
    });
    if (!datos) return;
    if (await guardar(actual ? `/tarjetas/${actual.Id}` : "/tarjetas", actual ? "PUT" : "POST", datos, actual ? "Billetera actualizada" : "Billetera agregada", nombreTarjeta(datos))) onCerrar();
  }

  return (
    <form onSubmit={(e) => void enviar(e)} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="billetera">Billetera</Label>
        <CampoSugerencias id="billetera" value={nombre} opciones={OPCIONES} onEscribir={setNombre} required minLength={2} maxLength={60} placeholder="Escoja o escriba" />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="alias">Nombre corto (opcional)</Label>
        <Input id="alias" value={alias} onChange={(e) => setAlias(e.target.value)} minLength={2} maxLength={60} autoComplete="off" placeholder="Ej.: Personal" className="h-11" />
      </div>
      <div className="flex flex-col gap-1.5 sm:col-span-2">
        <Label htmlFor="origen">¿De dónde sale el dinero?</Label>
        <select id="origen" value={origen} onChange={(e) => setOrigen(e.target.value)} className="h-11 w-full rounded-lg border border-border bg-card px-3 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 md:text-sm">
          <option value={PROPIO}>De su propio saldo</option>
          {conNumero.map((t) => <option key={t.Id} value={t.Id}>{nombreTarjeta(t)} · {t.Tipo === "C" ? "Crédito" : "Débito"}</option>)}
        </select>
      </div>
      {origen === PROPIO && (
        <div className="flex flex-col gap-1.5 sm:col-span-2">
          <Label htmlFor="saldo">Saldo de hoy (opcional)</Label>
          <CampoMonto id="saldo" min="0" value={monto} onChange={(e) => setMonto(e.target.value)} />
          <p className="text-xs text-muted-foreground">Cada gasto que registre con ella se resta de aquí. El saldo no se suma a sus ingresos.</p>
        </div>
      )}
      <DialogFooter className="flex-row gap-2 sm:col-span-2">
        <Button type="button" variant="outline" className="h-11 flex-1" onClick={onCerrar}>Cancelar</Button>
        <Button type="submit" className="h-11 flex-1" disabled={guardando}>{guardando && <Loader2 className="animate-spin" />} {actual ? "Guardar" : "Agregar"}</Button>
      </DialogFooter>
    </form>
  );
}
