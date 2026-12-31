import { useEffect, useState, type ChangeEvent, type CompositionEvent, type FormEvent } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { categoriaDeMotivo, MAX_MOTIVO, transaccionSchema } from "@cf/shared";
import { validar } from "@/lib/validar";

import { IconoCategoria } from "@/components/icono-categoria";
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
import { avisarRecuperado, leerBorrador, useBorrador } from "@/lib/borrador";
import { sinClasificar } from "@/lib/categorias";
import { useTransacciones } from "@/lib/data";
import { nombreTarjeta, TIPOS } from "@/lib/bancos";
import { formatDate, formatHora, formatMoney, toDateInputValue } from "@/lib/format";
import { useUI } from "@/lib/ui-store";
import type { Categoria, Tarjeta, Transaccion } from "@/lib/types";

/* ============================================================================
   TRANSACCION FORM
   ----------------------------------------------------------------------------
   Dialog que crea o edita una transaccion (POST/PATCH /api/transacciones).
   Las categorias vienen del catalogo global (con tipo I/G agrupadas).
============================================================================ */

/** Quita lo que no sea letra, numero o espacio al escribir o pegar. Mientras se compone una tilde no se toca. */
const letrasYNumeros = (guardar: (v: string) => void, /** Otros permitidos, para dentro de [] */ otros = "") => {
  const limpiar = (v: string) => guardar(v.replace(new RegExp(`[^\\p{L}\\p{M}\\d ${otros}]`, "gu"), ""));
  return {
    onChange: (e: ChangeEvent<HTMLInputElement>) => ((e.nativeEvent as InputEvent).isComposing ? guardar(e.target.value) : limpiar(e.target.value)),
    onCompositionEnd: (e: CompositionEvent<HTMLInputElement>) => limpiar(e.currentTarget.value),
  };
};

const SIN_TARJETA = "0"; // efectivo, transferencia, etc.

/** Lo que se estaba escribiendo; `id` es la transaccion que se editaba */
export type BorradorTransaccion = { id: number | null; categoriaId: string; tarjetaId: string; monto: string; fecha: string; descripcion: string; motivo?: string; hora?: string; devolucion?: boolean };

const ahora = () => new Date().toTimeString().slice(0, 5);
const esHoy = (fecha: string) => fecha === toDateInputValue(new Date());

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Categorias ya cargadas por el padre */
  categorias: Categoria[];
  tarjetas: Tarjeta[];
  /** Tarjeta ya elegida al crear (desde el Wallet) */
  tarjetaInicial?: number | null;
  /** Si viene una transaccion, edita; si no, crea */
  transaccion?: Transaccion | null;
  /** Solo pide en que se gasto y su categoria */
  soloMotivo?: boolean;
  token: string;
  onSaved: () => void;
};

export function TransaccionForm({ open, onOpenChange, categorias, tarjetas, tarjetaInicial, transaccion, soloMotivo = false, token, onSaved }: Props) {
  const [categoriaId, setCategoriaId] = useState("");
  const [tarjetaId, setTarjetaId] = useState(SIN_TARJETA);
  const [monto, setMonto] = useState("");
  const [fecha, setFecha] = useState("");
  const [hora, setHora] = useState("");
  /** La hora la puso la app, no la persona: si cambia el dia ya no vale */
  const [horaSugerida, setHoraSugerida] = useState(false);
  const [descripcion, setDescripcion] = useState("");
  const [motivo, setMotivo] = useState("");
  /** La categoria la puso la app por el motivo: sigue al motivo hasta que la persona elija otra */
  const [porMotivo, setPorMotivo] = useState(false);
  const historial = useTransacciones().data;
  /** Dinero que le regresaron: se guarda en negativo y se resta de los gastos */
  const [devolucion, setDevolucion] = useState(false);
  const [saving, setSaving] = useState(false);

  // Al abrir: precarga los valores (edicion) o valores por defecto (creacion)
  useEffect(() => {
    if (!open) return;
    setPorMotivo(false);
    const b = leerBorrador<BorradorTransaccion>("transaccion");
    if (b && b.id === (transaccion?.Id ?? null) && !tarjetaInicial) {
      setCategoriaId(b.categoriaId);
      setTarjetaId(b.tarjetaId);
      setMonto(b.monto);
      setFecha(b.fecha);
      setDescripcion(b.descripcion);
      setMotivo(b.motivo ?? "");
      setHora(b.hora ?? "");
      setHoraSugerida(false);
      setDevolucion(!!b.devolucion);
      avisarRecuperado();
      return;
    }
    setDevolucion((transaccion?.Monto ?? 0) < 0);
    setMotivo(transaccion?.Motivo ?? "");
    setHora(transaccion ? (transaccion.Hora ?? "") : ahora());
    setHoraSugerida(!transaccion);
    if (transaccion) {
      setCategoriaId(String(transaccion.CategoriaId));
      setTarjetaId(String(transaccion.TarjetaId ?? SIN_TARJETA));
      setMonto(String(Math.abs(transaccion.Monto)));
      setFecha(toDateInputValue(transaccion.Fecha));
      setDescripcion(transaccion.Descripcion ?? "");
    } else {
      setCategoriaId("");
      const { tarjetaPredeterminada } = useUI.getState();
      const habitual = tarjetas.find((t) => t.Id === tarjetaPredeterminada)?.Id;
      setTarjetaId(String(tarjetaInicial ?? habitual ?? SIN_TARJETA));
      setMonto("");
      setFecha(toDateInputValue(new Date()));
      setDescripcion("");
    }
    // Sin `tarjetas`: si se actualizan con el formulario abierto, no debe borrarse lo escrito
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, transaccion, tarjetaInicial]);
  const id = transaccion?.Id ?? null;
  useBorrador("transaccion", open, id || categoriaId || monto || descripcion ? { id, categoriaId, tarjetaId, monto, fecha, descripcion, motivo, hora, devolucion } : null);

  const esIngreso = categorias.find((c) => String(c.Id) === categoriaId)?.Tipo === "I";

  function escribirMotivo(texto: string) {
    setMotivo(texto);
    const actual = categorias.find((c) => String(c.Id) === categoriaId);
    if (!porMotivo && !sinClasificar(actual)) return; // ya la eligio la persona
    const propuesta = categoriaDeMotivo(texto, categorias, historial) ?? categorias.find(sinClasificar);
    if (!propuesta) return;
    setCategoriaId(String(propuesta.Id));
    setPorMotivo(true);
  }

  const aPersona = !esIngreso && !!transaccion && tarjetas.some((t) => String(t.Id) === tarjetaId && t.Tipo === "B");

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!categoriaId || !monto || !fecha) {
      toast.error(!monto ? "Escriba el monto" : !fecha ? "Elija la fecha" : "Elija la categoría");
      return;
    }
    // Un ingreso no se paga con tarjeta, aunque el importado recuerda a donde llego. Solo se envia si cambio
    const tarjeta = esIngreso ? (transaccion?.categoria?.Tipo === "I" ? (transaccion.TarjetaId ?? null) : null) : Number(tarjetaId) || null;
    const datos = validar(transaccionSchema, {
      CategoriaId: Number(categoriaId),
      Monto: Number(monto),
      Fecha: new Date(fecha).toISOString(),
      Descripcion: descripcion.trim(), // vacia: la API la borra
      ...(motivo.trim() !== (transaccion?.Motivo ?? "") ? { Motivo: motivo.trim() } : {}),
      ...(hora !== (transaccion?.Hora ?? "") ? { Hora: hora } : {}),
      ...(tarjeta !== (transaccion?.TarjetaId ?? null) ? { TarjetaId: tarjeta } : {}),
    });
    if (!datos) return;
    const payload = devolucion && !esIngreso ? { ...datos, Monto: -datos.Monto } : datos;
    setSaving(true);
    const detalle = { description: `${categorias.find((c) => String(c.Id) === categoriaId)?.Nombre ?? ""} · ${formatMoney(datos.Monto)}` };
    try {
      if (transaccion) {
        await apiRequest(`/transacciones/${transaccion.Id}`, { method: "PATCH", body: payload, token });
        toast.success("Transacción actualizada", detalle);
      } else {
        await apiRequest("/transacciones", { method: "POST", body: payload, token });
        toast.success("Transacción registrada", detalle);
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
      <DialogContent className="max-h-seguro overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            {soloMotivo ? "Poner motivo del gasto" : transaccion ? "Editar transacción" : "Nueva transacción"}
          </DialogTitle>
          <DialogDescription>
            {soloMotivo && transaccion ? `${transaccion.Descripcion} · ${formatMoney(transaccion.Monto)} · ${formatDate(transaccion.Fecha)}${transaccion.Hora ? `, ${formatHora(transaccion.Hora)}` : ""}` : "El tipo (ingreso o gasto) lo define la categoría elegida."}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          {/* Categoria (agrupada por tipo) */}
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="categoria">Categoría</Label>
            <Select value={categoriaId} onValueChange={(v) => { setCategoriaId(v); setPorMotivo(false); }} required>
              <SelectTrigger id="categoria" className="w-full data-[size=default]:h-14 rounded-xl px-4 text-base">
                <SelectValue placeholder="Elija una categoría" />
              </SelectTrigger>
              <SelectContent>
                {!soloMotivo && ingresos.length > 0 && (
                  <SelectGroup>
                    <SelectLabel>Ingresos</SelectLabel>
                    {ingresos.map((c) => (
                      <SelectItem key={c.Id} value={String(c.Id)}>
                        <span className="flex items-center gap-2">
                          <IconoCategoria categoria={c} className="size-7 rounded-md [&>svg]:size-4" />
                          {c.Nombre}
                        </span>
                      </SelectItem>
                    ))}
                  </SelectGroup>
                )}
                {gastos.length > 0 && (
                  <SelectGroup>
                    <SelectLabel>Gastos</SelectLabel>
                    {gastos.map((c) => (
                      <SelectItem key={c.Id} value={String(c.Id)}>
                        <span className="flex items-center gap-2">
                          <IconoCategoria categoria={c} className="size-7 rounded-md [&>svg]:size-4" />
                          {c.Nombre}
                        </span>
                      </SelectItem>
                    ))}
                  </SelectGroup>
                )}
              </SelectContent>
            </Select>
          </div>

          {!soloMotivo && <>
          {/* En un pago con Yape es el nombre de la persona */}
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="descripcion">{aPersona ? "Nombre de quien recibe el pago" : "Descripción (opcional)"}</Label>
            <Input
              id="descripcion"
              maxLength={aPersona ? 60 : 255}
              placeholder={aPersona ? "Ej: Rosa Pérez" : "Ej: mercado de la semana"}
              className="h-12"
              value={descripcion}
              // Yape y Plin escriben "PLIN - ANA" y "Ana Per*": esos signos se conservan
              {...(aPersona ? letrasYNumeros(setDescripcion, "*.\\-") : { onChange: (e: ChangeEvent<HTMLInputElement>) => setDescripcion(e.target.value) })}
            />
          </div>

          {/* Monto */}
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="monto">Monto</Label>
            <CampoMonto
              id="monto"
              required
              value={monto}
              onChange={(e) => setMonto(e.target.value)}
            />
          </div>

          {transaccion && categoriaId && !esIngreso && (
            <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm">
              <input type="checkbox" checked={devolucion} onChange={(e) => setDevolucion(e.target.checked)} className="size-5 shrink-0 accent-primary" />
              Me devolvieron este dinero: se resta de mis gastos
            </label>
          )}

          {/* Con que se pago (solo gastos) */}
          {!esIngreso && tarjetas.length > 0 && (
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="tarjeta">Pagado con</Label>
              <Select value={tarjetaId} onValueChange={setTarjetaId}>
                <SelectTrigger id="tarjeta" className="w-full min-w-0 rounded-xl px-4 text-base data-[size=default]:h-14">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={SIN_TARJETA}>Efectivo u otro medio</SelectItem>
                  {tarjetas.map((t) => (
                    <SelectItem key={t.Id} value={String(t.Id)}>{nombreTarjeta(t)} · {TIPOS[t.Tipo]}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          <div className="grid gap-4 min-[400px]:grid-cols-2">
          <div className="flex min-w-0 flex-col gap-1.5">
            <Label htmlFor="fecha">Fecha</Label>
            <Input
              id="fecha"
              type="date"
              required
              className="h-12"
              value={fecha}
              onChange={(e) => {
                setFecha(e.target.value);
                if (horaSugerida) setHora(esHoy(e.target.value) ? ahora() : "");
              }}
            />
          </div>
          <div className="flex min-w-0 flex-col gap-1.5">
            <Label htmlFor="hora">Hora (opcional)</Label>
            <Input id="hora" type="time" className="h-12" value={hora} onChange={(e) => { setHora(e.target.value); setHoraSugerida(false); }} />
          </div>
          </div>
          </>}

          {/* La descripcion ya dice a quien se pago: el motivo va aparte para no perder el nombre */}
          {transaccion?.Descripcion && (
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="motivo">Motivo{!soloMotivo && " (opcional)"}</Label>
              <Input id="motivo" maxLength={MAX_MOTIVO} placeholder="Ej: almuerzo" className="h-12" value={motivo} {...letrasYNumeros(escribirMotivo)} />
            </div>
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
              {saving ? "Guardando..." : "Guardar"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}