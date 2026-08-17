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
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { apiRequest } from "@/lib/api";
import { toDateInputValue } from "@/lib/format";
import type { Categoria, Transaccion } from "@/lib/types";

/* ============================================================================
   TRANSACCION FORM
   ----------------------------------------------------------------------------
   Dialog que crea o edita una transaccion (POST/PATCH /api/transacciones).
   Las categorias vienen del catalogo global (con tipo I/G agrupadas).
============================================================================ */

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Categorias ya cargadas por el padre */
  categorias: Categoria[];
  /** Si viene una transaccion, edita; si no, crea */
  transaccion?: Transaccion | null;
  token: string;
  onSaved: () => void;
};

export function TransaccionForm({ open, onOpenChange, categorias, transaccion, token, onSaved }: Props) {
  const [categoriaId, setCategoriaId] = useState("");
  const [monto, setMonto] = useState("");
  const [fecha, setFecha] = useState("");
  const [descripcion, setDescripcion] = useState("");
  const [saving, setSaving] = useState(false);

  // Al abrir: precarga los valores (edicion) o valores por defecto (creacion)
  useEffect(() => {
    if (!open) return;
    if (transaccion) {
      setCategoriaId(String(transaccion.CategoriaId));
      setMonto(String(transaccion.Monto));
      setFecha(toDateInputValue(transaccion.Fecha));
      setDescripcion(transaccion.Descripcion ?? "");
    } else {
      setCategoriaId("");
      setMonto("");
      setFecha(toDateInputValue(new Date()));
      setDescripcion("");
    }
  }, [open, transaccion]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!categoriaId || !monto || !fecha) {
      toast.error("Completa los campos obligatorios");
      return;
    }
    setSaving(true);
    const payload = {
      CategoriaId: Number(categoriaId),
      Monto: Number(monto),
      Fecha: new Date(fecha).toISOString(),
      ...(descripcion.trim() ? { Descripcion: descripcion.trim() } : {}),
    };
    try {
      if (transaccion) {
        await apiRequest(`/transacciones/${transaccion.Id}`, { method: "PATCH", body: payload, token });
        toast.success("Transaccion actualizada");
      } else {
        await apiRequest("/transacciones", { method: "POST", body: payload, token });
        toast.success("Transaccion registrada");
      }
      onSaved();
      onOpenChange(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "No se pudo guardar");
    } finally {
      setSaving(false);
    }
  }

  const ingresos = categorias.filter((c) => c.Tipo === "I");
  const gastos = categorias.filter((c) => c.Tipo === "G");

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-dvh overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            {transaccion ? "Editar transaccion" : "Nueva transaccion"}
          </DialogTitle>
          <DialogDescription>
            El tipo (ingreso o gasto) lo define la categoria elegida.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          {/* Categoria (agrupada por tipo) */}
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="categoria">Categoria</Label>
            <Select value={categoriaId} onValueChange={setCategoriaId} required>
              <SelectTrigger id="categoria" className="h-12">
                <SelectValue placeholder="Elige una categoria" />
              </SelectTrigger>
              <SelectContent>
                {ingresos.length > 0 && (
                  <SelectGroup>
                    <SelectLabel>Ingresos</SelectLabel>
                    {ingresos.map((c) => (
                      <SelectItem key={c.Id} value={String(c.Id)}>
                        {c.Nombre}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                )}
                {gastos.length > 0 && (
                  <SelectGroup>
                    <SelectLabel>Gastos</SelectLabel>
                    {gastos.map((c) => (
                      <SelectItem key={c.Id} value={String(c.Id)}>
                        {c.Nombre}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                )}
              </SelectContent>
            </Select>
          </div>

          {/* Monto */}
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="monto">Monto</Label>
            <Input
              id="monto"
              type="number"
              inputMode="decimal"
              min="0.01"
              step="0.01"
              required
              placeholder="0.00"
              className="h-12"
              value={monto}
              onChange={(e) => setMonto(e.target.value)}
            />
          </div>

          {/* Fecha */}
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="fecha">Fecha</Label>
            <Input
              id="fecha"
              type="date"
              required
              className="h-12"
              value={fecha}
              onChange={(e) => setFecha(e.target.value)}
            />
          </div>

          {/* Descripcion (opcional) */}
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="descripcion">Descripcion (opcional)</Label>
            <Input
              id="descripcion"
              maxLength={255}
              placeholder="Ej: mercado de la semana"
              className="h-12"
              value={descripcion}
              onChange={(e) => setDescripcion(e.target.value)}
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
              {saving ? "Guardando..." : "Guardar"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}