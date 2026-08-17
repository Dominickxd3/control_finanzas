"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";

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
import { formatMoney } from "@/lib/format";
import type { MetaAhorro } from "@/lib/types";

/* ============================================================================
   META FORM: dos dialogs
   ----------------------------------------------------------------------------
   - NuevoMetaDialog : crea una meta (POST /api/metas-ahorro).
   - AbonoDialog     : abona monto a una meta (PATCH, nuevo MontoActual).
============================================================================ */

type NuevoMetaProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  token: string;
  onSaved: () => void;
};

export function NuevoMetaDialog({ open, onOpenChange, token, onSaved }: NuevoMetaProps) {
  const [nombre, setNombre] = useState("");
  const [montoObjetivo, setMontoObjetivo] = useState("");
  const [montoActual, setMontoActual] = useState("");
  const [fechaLimite, setFechaLimite] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setNombre("");
      setMontoObjetivo("");
      setMontoActual("");
      setFechaLimite("");
    }
  }, [open]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!nombre.trim() || !montoObjetivo) {
      toast.error("Nombre y monto objetivo son obligatorios");
      return;
    }
    setSaving(true);
    const payload = {
      Nombre: nombre.trim(),
      MontoObjetivo: Number(montoObjetivo),
      ...(montoActual ? { MontoActual: Number(montoActual) } : {}),
      ...(fechaLimite ? { FechaLimite: fechaLimite } : {}),
    };
    try {
      await apiRequest("/metas-ahorro", { method: "POST", body: payload, token });
      toast.success("Meta creada");
      onSaved();
      onOpenChange(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "No se pudo crear la meta");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-dvh overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Nueva meta de ahorro</DialogTitle>
          <DialogDescription>
            Define un objetivo y ahorra de a poco con los abonos.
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
            <Input
              id="monto-objetivo"
              type="number"
              inputMode="decimal"
              min="0.01"
              step="0.01"
              required
              placeholder="0.00"
              className="h-12"
              value={montoObjetivo}
              onChange={(e) => setMontoObjetivo(e.target.value)}
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="monto-inicial">Monto inicial (opcional)</Label>
            <Input
              id="monto-inicial"
              type="number"
              inputMode="decimal"
              min="0"
              step="0.01"
              placeholder="0.00"
              className="h-12"
              value={montoActual}
              onChange={(e) => setMontoActual(e.target.value)}
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="fecha-limite">Fecha limite (opcional)</Label>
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
              className="h-12 flex-1"
              onClick={() => onOpenChange(false)}
            >
              Cancelar
            </Button>
            <Button type="submit" disabled={saving} className="h-12 flex-1">
              {saving && <Loader2 className="animate-spin" />}
              {saving ? "Guardando..." : "Crear meta"}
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
    if (open) setMonto("");
  }, [open, meta]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!meta || !monto) return;
    const cantidad = Number(monto);
    if (!Number.isFinite(cantidad) || cantidad <= 0) {
      toast.error("Ingresa un monto valido");
      return;
    }
    setSaving(true);
    try {
      await apiRequest(`/metas-ahorro/${meta.Id}`, {
        method: "PATCH",
        body: { MontoActual: meta.MontoActual + cantidad },
        token,
      });
      toast.success(`Abonado ${formatMoney(cantidad)} a "${meta.Nombre}"`);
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
      <DialogContent className="max-h-dvh overflow-y-auto sm:max-w-md">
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
            <Input
              id="abono"
              type="number"
              inputMode="decimal"
              min="0.01"
              step="0.01"
              required
              autoFocus
              placeholder="0.00"
              className="h-12"
              value={monto}
              onChange={(e) => setMonto(e.target.value)}
            />
          </div>

          <DialogFooter className="gap-2 sm:gap-2">
            <Button
              type="button"
              variant="outline"
              className="h-12 flex-1"
              onClick={() => onOpenChange(false)}
            >
              Cancelar
            </Button>
            <Button type="submit" disabled={saving} className="h-12 flex-1">
              {saving && <Loader2 className="animate-spin" />}
              {saving ? "Abonando..." : "Abonar"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}