import { useEffect, useState, type FormEvent } from "react";
import { tarjetaSchema } from "@cf/shared";
import { CircleCheck } from "lucide-react";
import { motion } from "motion/react";
import { useNavigate } from "react-router";
import { toast } from "sonner";

import { CampoSugerencias } from "@/components/campo-sugerencias";
import { Encabezado } from "@/components/comun";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { ImportarEstado } from "@/components/tarjetas/importar-estado";
import { Wallet } from "@/components/tarjetas/wallet";
import { avisarRecuperado, leerBorrador, useBorrador } from "@/lib/borrador";
import { apiRequest } from "@/lib/api";
import { bancoDe, disenoTarjeta } from "@/lib/bancos";
import { confirmar } from "@/lib/confirmar";
import { useAuth } from "@/lib/auth";
import type { Tarjeta } from "@/lib/types";
import { useRefrescar, useTarjetas } from "@/lib/data";
import { CATALOGO } from "@/lib/tarjetas-catalogo";
import { validar } from "@/lib/validar";

const VACIO = { Banco: "", Alias: "", Tipo: "C", Marca: "", Ultimos4: "", Moneda: "PEN", LineaCredito: "", DiaCorte: "", DiaPago: "" };
const SELECT = "h-11 w-full rounded-lg border border-border bg-card px-3 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 md:text-sm";

const muestra = (banco: string, alias: string, tipo?: Tarjeta["Tipo"]) => `linear-gradient(115deg, ${disenoTarjeta(banco, alias, tipo).fondo.join(", ")})`;
const BANCOS = CATALOGO.map((b) => ({ texto: b.nombre, muestra: muestra(b.nombre, "") }));

export default function TarjetasPage() {
  const { token } = useAuth();
  const navigate = useNavigate();
  const consulta = useTarjetas();
  const refrescar = useRefrescar();
  const tarjetas = consulta.data ?? [];
  const loading = consulta.isLoading;
  const error = consulta.isError ? "No se pudieron cargar las tarjetas. Verifique que ejecutó database/002_tarjetas.sql y database/004_marca_tarjetas.sql." : null;
  const cargar = () => refrescar("tarjetas");
  const [borrador] = useState(() => leerBorrador<{ form: typeof VACIO; editando: number | null }>("tarjeta"));
  const [form, setForm] = useState(borrador?.form ?? VACIO);
  const [editando, setEditando] = useState<number | null>(borrador?.editando ?? null);
  useBorrador("tarjeta", true, editando !== null || JSON.stringify(form) !== JSON.stringify(VACIO) ? { form, editando } : null);
  useEffect(() => { if (borrador) avisarRecuperado(); }, [borrador]);
  const [saving, setSaving] = useState(false);
  const [importar, setImportar] = useState<Tarjeta | null>(null);

  // Confirmacion breve bajo las tarjetas al agregar o editar una
  const [listo, setListo] = useState(false);
  useEffect(() => {
    if (!listo) return;
    const t = window.setTimeout(() => setListo(false), 2500);
    return () => window.clearTimeout(t);
  }, [listo]);

  const campo = (k: keyof typeof VACIO) => ({
    id: k,
    value: form[k],
    onChange: (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value })),
  });

  // Primero las del tipo elegido; al escoger una se completan el tipo y la marca
  const productos = (bancoDe(form.Banco)?.productos ?? [])
    .map((p) => {
      const tipo = p.tipo ?? "C";
      return { texto: p.nombre, detalle: tipo === "C" ? "Crédito" : "Débito", muestra: muestra(form.Banco, p.nombre, tipo), tipo, marca: p.marca };
    })
    .sort((a, b) => Number(b.tipo === form.Tipo) - Number(a.tipo === form.Tipo));

  function editar(t: Tarjeta) {
    setEditando(t.Id);
    setForm({
      Banco: t.Banco,
      Alias: t.Alias,
      Tipo: t.Tipo,
      Marca: t.Marca ?? "",
      Ultimos4: t.Ultimos4,
      Moneda: t.Moneda,
      LineaCredito: String(t.LineaCredito ?? ""),
      DiaCorte: String(t.DiaCorte ?? ""),
      DiaPago: String(t.DiaPago ?? ""),
    });
    document.getElementById("Banco")?.focus(); // en movil, lleva al formulario
  }

  function limpiar() {
    setEditando(null);
    setForm(VACIO);
  }

  async function guardar(e: FormEvent) {
    e.preventDefault();
    const numero = (v: string) => (v === "" ? undefined : Number(v));
    const credito = form.Tipo === "C";
    const datos = validar(tarjetaSchema, {
      ...form,
      Alias: form.Alias.toUpperCase(),
      Marca: form.Marca || undefined,
      LineaCredito: credito ? numero(form.LineaCredito) : undefined,
      DiaCorte: credito ? numero(form.DiaCorte) : undefined,
      DiaPago: credito ? numero(form.DiaPago) : undefined,
    });
    if (!datos) return;
    setSaving(true);
    try {
      await apiRequest(editando ? `/tarjetas/${editando}` : "/tarjetas", { method: editando ? "PUT" : "POST", token, body: datos });
      limpiar();
      await cargar();
      setListo(true);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "No se pudo guardar");
    } finally {
      setSaving(false);
    }
  }

  async function eliminar(t: Tarjeta) {
    if (!(await confirmar("¿Eliminar tarjeta?", `${t.Banco} · ${t.Alias} (•••• ${t.Ultimos4}) se quitará de su Wallet. Sus gastos registrados se conservan. No se puede deshacer.`))) return;
    try {
      await apiRequest(`/tarjetas/${t.Id}`, { method: "DELETE", token });
      if (t.Id === editando) limpiar();
      toast.success("Tarjeta eliminada");
      await refrescar("tarjetas", "transacciones");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "No se pudo eliminar");
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <Encabezado titulo="Mis tarjetas" detalle="Solo los últimos 4 dígitos. Nunca escriba el número completo, el CVV ni la clave." />

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Card className="bg-secondary p-6">
          {loading ? (
            <Skeleton className="h-56 w-full" />
          ) : error ? (
            <div className="text-center">
              <p className="text-sm text-destructive">{error}</p>
              <Button className="mt-4 h-11" onClick={() => void cargar()}>Reintentar</Button>
            </div>
          ) : tarjetas.length === 0 ? (
            <p className="py-16 text-center text-sm text-muted-foreground">Aún no hay tarjetas. Agregue la primera.</p>
          ) : (
            <Wallet tarjetas={tarjetas} onGasto={(t) => void navigate("/transacciones", { state: { tarjetaId: t.Id } })} onImportar={setImportar} onEdit={editar} onDelete={(t) => void eliminar(t)} />
          )}
          <div role="status">
            {listo && (
              <motion.div
                initial={{ opacity: 0, scale: 0.8 }}
                animate={{ opacity: 1, scale: 1 }}
                className="flex flex-col items-center gap-2 text-muted-foreground"
              >
                <CircleCheck className="size-14 text-[#007aff]" strokeWidth={1.25} aria-hidden="true" />
                Listo
              </motion.div>
            )}
          </div>
        </Card>

        <Card className="overflow-visible p-6">
          <h2 className="text-base font-semibold">{editando ? "Editar tarjeta" : "Agregar tarjeta"}</h2>
          <form onSubmit={guardar} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2 space-y-1.5">
              <Label htmlFor="Banco">Banco</Label>
              <CampoSugerencias id="Banco" value={form.Banco} opciones={BANCOS} onEscribir={(Banco) => setForm((f) => ({ ...f, Banco }))} onElegir={() => document.getElementById("Alias")?.focus()} required minLength={2} maxLength={60} placeholder="Escoja o escriba" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="Alias">Alias</Label>
              <CampoSugerencias id="Alias" value={form.Alias} opciones={productos} onEscribir={(Alias) => setForm((f) => ({ ...f, Alias }))} onElegir={(p) => setForm((f) => ({ ...f, Tipo: p.tipo, Marca: p.marca ?? f.Marca }))} required minLength={2} maxLength={60} autoCapitalize="characters" placeholder={productos.length ? "Escoja o escriba" : undefined} className="uppercase placeholder:normal-case" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="Ultimos4">Últimos 4 dígitos</Label>
              <Input {...campo("Ultimos4")} required inputMode="numeric" pattern="\d{4}" maxLength={4} autoComplete="off" className="h-11" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="Tipo">Tipo</Label>
              <select {...campo("Tipo")} className={SELECT}>
                <option value="C">Crédito</option>
                <option value="D">Débito</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="Moneda">Moneda</Label>
              <select {...campo("Moneda")} className={SELECT}>
                <option value="PEN">Soles (PEN)</option>
                <option value="USD">Dólares (USD)</option>
              </select>
            </div>
            <div className="sm:col-span-2 space-y-1.5">
              <Label htmlFor="Marca">Marca (opcional)</Label>
              <select {...campo("Marca")} className={SELECT}>
                <option value="">Sin especificar</option>
                <option value="VISA">Visa</option>
                <option value="MASTERCARD">Mastercard</option>
                <option value="AMEX">American Express</option>
              </select>
            </div>
            {form.Tipo === "C" && (
              <>
                <div className="sm:col-span-2 space-y-1.5">
                  <Label htmlFor="LineaCredito">Línea de crédito</Label>
                  <Input {...campo("LineaCredito")} type="number" min="0" step="0.01" className="h-11" />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="DiaCorte">Día de corte</Label>
                  <Input {...campo("DiaCorte")} type="number" min="1" max="31" className="h-11" />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="DiaPago">Día de pago</Label>
                  <Input {...campo("DiaPago")} type="number" min="1" max="31" className="h-11" />
                </div>
              </>
            )}
            {editando && (
              <Button type="button" variant="outline" disabled={saving} className="h-11" onClick={limpiar}>
                Cancelar
              </Button>
            )}
            <Button type="submit" disabled={saving} className={`h-11 ${editando ? "" : "sm:col-span-2"}`}>
              {saving ? "Guardando..." : editando ? "Guardar cambios" : "Agregar tarjeta"}
            </Button>
          </form>
        </Card>
      </div>
      <ImportarEstado tarjeta={importar} onCerrar={() => setImportar(null)} />
    </div>
  );
}
