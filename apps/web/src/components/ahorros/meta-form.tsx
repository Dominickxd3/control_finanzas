import { useEffect, useState, type FormEvent } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { abonoSchema, metaParcialSchema, metaSchema } from "@cf/shared";
import { validar } from "@/lib/validar";

import { Anillo } from "@/components/ahorros/anillo";
import { CampoMonto } from "@/components/campo-monto";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { apiRequest } from "@/lib/api";
import { avisarRecuperado, leerBorrador, useBorrador } from "@/lib/borrador";
import { formatMoney } from "@/lib/format";
import type { MetaAhorro } from "@/lib/types";

/* ============================================================================
   META FORM: dos dialogs
   ----------------------------------------------------------------------------
   - MetaDialog      : crea una meta (POST) o corrige una existente (PATCH).
   - AbonoDialog     : abona monto a una meta (POST /metas-ahorro/:id/abonos).
============================================================================ */

/** Lo que se estaba escribiendo; `id` es la meta */
export type BorradorMeta = { id: number | null; nombre: string; montoObjetivo: string; montoActual: string; fechaLimite: string };
export type BorradorAbono = { id: number; monto: string };

type MetaDialogProps = {
  /** Meta que se corrige; null para crear una */
  meta: MetaAhorro | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  token: string;
  onSaved: () => void;
};

export function MetaDialog({ meta, open, onOpenChange, token, onSaved }: MetaDialogProps) {
  const [nombre, setNombre] = useState("");
  const [montoObjetivo, setMontoObjetivo] = useState("");
  const [montoActual, setMontoActual] = useState("");
  const [fechaLimite, setFechaLimite] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      const b = leerBorrador<BorradorMeta>("meta");
      if (b && b.id === (meta?.Id ?? null)) {
        setNombre(b.nombre);
        setMontoObjetivo(b.montoObjetivo);
        setMontoActual(b.montoActual);
        setFechaLimite(b.fechaLimite);
        avisarRecuperado();
        return;
      }
      setNombre(meta?.Nombre ?? "");
      setMontoObjetivo(meta ? String(meta.MontoObjetivo) : "");
      setMontoActual(meta ? String(meta.MontoActual) : "");
      setFechaLimite(meta?.FechaLimite?.slice(0, 10) ?? "");
    }
  }, [open, meta]);
  const id = meta?.Id ?? null;
  useBorrador("meta", open, id || nombre || montoObjetivo || montoActual ? { id, nombre, montoObjetivo, montoActual, fechaLimite } : null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!nombre.trim() || !montoObjetivo) {
      toast.error(!nombre.trim() ? "Escriba un nombre para la meta" : "Escriba cuánto quiere ahorrar");
      return;
    }
    // Al corregir viaja solo lo que cambio: asi no pisa un abono hecho en otro equipo
    const payload = meta
      ? validar(metaParcialSchema, {
          ...(nombre.trim() !== meta.Nombre ? { Nombre: nombre.trim() } : {}),
          ...(Number(montoObjetivo) !== meta.MontoObjetivo ? { MontoObjetivo: Number(montoObjetivo) } : {}),
          ...(Number(montoActual) !== meta.MontoActual ? { MontoActual: Number(montoActual) } : {}),
          ...(fechaLimite !== (meta.FechaLimite?.slice(0, 10) ?? "") ? { FechaLimite: fechaLimite } : {}),
        })
      : validar(metaSchema, {
          Nombre: nombre.trim(),
          MontoObjetivo: Number(montoObjetivo),
          ...(montoActual ? { MontoActual: Number(montoActual) } : {}),
          ...(fechaLimite ? { FechaLimite: fechaLimite } : {}),
        });
    if (!payload) return;
    if (meta && Object.keys(payload).length === 0) return onOpenChange(false);
    setSaving(true);
    try {
      await apiRequest(meta ? `/metas-ahorro/${meta.Id}` : "/metas-ahorro", { method: meta ? "PATCH" : "POST", body: payload, token });
      toast.success(meta ? "Meta actualizada" : "Meta creada", { description: payload.Nombre });
      onSaved();
      onOpenChange(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : meta ? "No se pudo guardar la meta" : "No se pudo crear la meta");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-seguro overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{meta ? "Editar meta" : "Nueva meta de ahorro"}</DialogTitle>
          <DialogDescription>
            {meta ? "Si abonó de más o de menos, corrija el total ahorrado. Vacío es S/ 0.00." : "Defina un objetivo y ahorre de a poco con los abonos."}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="nombre">Nombre</Label>
            <Input
              id="nombre"
              maxLength={100}
              required
              placeholder="Ej: PlayStation 5"
              className="h-12"
              value={nombre}
              onChange={(e) => setNombre(e.target.value)}
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="monto-objetivo">Monto objetivo</Label>
            <CampoMonto
              id="monto-objetivo"
              required
              value={montoObjetivo}
              onChange={(e) => setMontoObjetivo(e.target.value)}
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="monto-inicial">{meta ? "Total ahorrado" : "Monto inicial (opcional)"}</Label>
            <CampoMonto
              id="monto-inicial"
              min="0"
              value={montoActual}
              onChange={(e) => setMontoActual(e.target.value)}
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="fecha-limite">Fecha límite (opcional)</Label>
            <Input
              id="fecha-limite"
              type="date"
              className="h-12"
              value={fechaLimite}
              onChange={(e) => setFechaLimite(e.target.value)}
            />
          </div>

          <DialogFooter className="gap-2 sm:gap-2">
            <Button
              type="button"
              variant="outline"
              className="h-12 sm:flex-1"
              onClick={() => onOpenChange(false)}
            >
              Cancelar
            </Button>
            <Button type="submit" disabled={saving} className="h-12 sm:flex-1">
              {saving && <Loader2 className="animate-spin" />}
              {saving ? "Guardando..." : meta ? "Guardar" : "Crear meta"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/* ----------------------------------------------------------------------
   ABONO DIALOG : suma un monto al MontoActual de la meta
---------------------------------------------------------------------- */

type AbonoProps = {
  meta: MetaAhorro | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  token: string;
  onSaved: () => void;
};

export function AbonoDialog({ meta, open, onOpenChange, token, onSaved }: AbonoProps) {
  const [monto, setMonto] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    const b = leerBorrador<BorradorAbono>("abono");
    const mio = b?.id === meta?.Id;
    setMonto(b && mio ? b.monto : "");
    if (b && mio) avisarRecuperado();
  }, [open, meta]);
  useBorrador("abono", open, meta && monto ? { id: meta.Id, monto } : null);

  const falta = meta ? Math.round((meta.MontoObjetivo - meta.MontoActual) * 100) / 100 : 0;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!meta || !monto) return;
    const payload = validar(abonoSchema, { Monto: Number(monto) });
    if (!payload) return;
    setSaving(true);
    try {
      await apiRequest(`/metas-ahorro/${meta.Id}/abonos`, {
        method: "POST",
        body: payload,
        token,
      });
      toast.success(`Abonado ${formatMoney(payload.Monto)} a "${meta.Nombre}"`);
      onSaved();
      onOpenChange(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "No se pudo abonar");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-seguro overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Abonar a la meta</DialogTitle>
          <DialogDescription>
            {meta ? (
              <>
                {meta.Nombre} · {formatMoney(meta.MontoActual)} de {formatMoney(meta.MontoObjetivo)}
              </>
            ) : (
              "Selecciona una meta"
            )}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="abono">Monto a abonar</Label>
            <CampoMonto
              id="abono"
              required
              autoFocus
              value={monto}
              onChange={(e) => setMonto(e.target.value)}
            />
            <div role="group" aria-label="Montos rápidos" className="mt-1 flex flex-wrap gap-2">
              {[20, 50, 100].filter((v) => v < falta).map((v) => (
                <Button key={v} type="button" variant="outline" className="h-11 flex-1 px-3" onClick={() => setMonto(String(v))}>S/ {v}</Button>
              ))}
              {falta > 0 && (
                <Button type="button" variant="outline" className="h-11 flex-1 px-3" onClick={() => setMonto(String(falta))}>Completar</Button>
              )}
            </div>
          </div>

          {meta && Number(monto) > 0 && (
            <p aria-live="polite" className="flex items-center gap-3 rounded-xl bg-muted p-3 text-sm">
              <Anillo porcentaje={((meta.MontoActual + Number(monto)) / meta.MontoObjetivo) * 100} />
              <span>
                <strong className="block font-semibold tabular-nums">Tendría {formatMoney(meta.MontoActual + Number(monto))}</strong>
                <span className="text-muted-foreground tabular-nums">{falta - Number(monto) > 0 ? `Le faltarían ${formatMoney(falta - Number(monto))}` : "¡Cumpliría su meta!"}</span>
              </span>
            </p>
          )}

          <DialogFooter className="gap-2 sm:gap-2">
            <Button
              type="button"
              variant="outline"
              className="h-12 sm:flex-1"
              onClick={() => onOpenChange(false)}
            >
              Cancelar
            </Button>
            <Button type="submit" disabled={saving} className="h-12 sm:flex-1">
              {saving && <Loader2 className="animate-spin" />}
              {saving ? "Abonando..." : "Abonar"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}