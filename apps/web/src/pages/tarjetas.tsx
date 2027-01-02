import { useEffect, useState, type FormEvent } from "react";
import { cuentasSchema, numerosAnterioresSchema, tarjetaSchema } from "@cf/shared";
import { CircleCheck, Plus, WalletCards } from "lucide-react";
import { motion } from "motion/react";
import { useLocation, useNavigate } from "react-router";
import { toast } from "sonner";

import { CampoSugerencias } from "@/components/campo-sugerencias";
import { Encabezado } from "@/components/comun";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { BilleteraForm, type BilleteraEnCurso } from "@/components/tarjetas/billetera";
import { CambioTarjeta } from "@/components/tarjetas/cambio";
import { VistaTarjeta } from "@/components/tarjetas/cara";
import { ImportarEstado } from "@/components/tarjetas/importar-estado";
import { WalletDetalle } from "@/components/tarjetas/wallet";
import { avisarRecuperado, leerBorrador, useBorrador } from "@/lib/borrador";
import { apiRequest } from "@/lib/api";
import { bancoDe, disenoTarjeta, nombreTarjeta } from "@/lib/bancos";
import { confirmar } from "@/lib/confirmar";
import { useAuth } from "@/lib/auth";
import type { Tarjeta } from "@/lib/types";
import { useRefrescar, useTarjetas } from "@/lib/data";
import { CATALOGO } from "@/lib/tarjetas-catalogo";
import { useUI } from "@/lib/ui-store";
import { validar } from "@/lib/validar";

const VACIO = { Banco: "", Alias: "", Tipo: "C", Marca: "", Ultimos4: "", Moneda: "PEN", LineaCredito: "", DiaCorte: "", DiaPago: "", Anteriores: "", Cuentas: "" };
const SELECT = "h-11 w-full rounded-lg border border-border bg-card px-3 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 md:text-sm";

const muestra = (banco: string, alias: string, tipo?: Tarjeta["Tipo"]) => `linear-gradient(115deg, ${disenoTarjeta(banco, alias, tipo).fondo.join(", ")})`;
const BANCOS = CATALOGO.map((b) => ({ texto: b.nombre, muestra: muestra(b.nombre, "") }));

export default function TarjetasPage() {
  const { token } = useAuth();
  const navigate = useNavigate();
  const { search, key: visita } = useLocation(); // un aviso abre su tarjeta: /tarjetas?tarjeta=3
  const consulta = useTarjetas();
  const refrescar = useRefrescar();
  const tarjetas = consulta.data ?? [];
  const loading = consulta.isLoading;
  const error = consulta.isError ? "No se pudieron cargar las tarjetas. Intente más tarde." : null;
  const cargar = () => refrescar("tarjetas");
  const [borrador] = useState(() => leerBorrador<{ form: typeof VACIO; editando: number | null }>("tarjeta"));
  const [form, setForm] = useState(borrador?.form ?? VACIO);
  const [editando, setEditando] = useState<number | null>(borrador?.editando ?? null);
  const [abierto, setAbierto] = useState(!!borrador);
  useBorrador("tarjeta", abierto, editando !== null || JSON.stringify(form) !== JSON.stringify(VACIO) ? { form, editando } : null);
  useEffect(() => { if (borrador) avisarRecuperado(); }, [borrador]);
  const [saving, setSaving] = useState(false);
  const [billetera, setBilletera] = useState<Tarjeta | "nueva" | null>(null);
  /** La tarjeta de debito se agrega desde una billetera: al terminar se vuelve a ella */
  const [vuelta, setVuelta] = useState<{ billetera: Tarjeta | "nueva"; enCurso: BilleteraEnCurso } | null>(null);
  const [enCurso, setEnCurso] = useState<BilleteraEnCurso>();
  const [cambiar, setCambiar] = useState<Tarjeta | null>(null);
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
    .filter((p) => !vuelta || p.tipo === "D")
    .map((p) => {
      const tipo = p.tipo ?? "C";
      return { texto: p.nombre, detalle: tipo === "C" ? "Crédito" : "Débito", muestra: muestra(form.Banco, p.nombre, tipo), tipo, marca: p.marca };
    })
    .sort((a, b) => Number(b.tipo === form.Tipo) - Number(a.tipo === form.Tipo));

  function editar(t: Tarjeta) {
    if (t.Tipo === "B") return setBilletera(t);
    setEditando(t.Id);
    setForm({
      Banco: t.Banco,
      Alias: t.Alias,
      Tipo: t.Tipo,
      Marca: t.Marca ?? "",
      Ultimos4: t.Ultimos4 ?? "",
      Moneda: t.Moneda,
      LineaCredito: String(t.LineaCredito ?? ""),
      DiaCorte: String(t.DiaCorte ?? ""),
      DiaPago: String(t.DiaPago ?? ""),
      Anteriores: (t.NumerosAnteriores ?? []).join(", "),
      Cuentas: (t.Cuentas ?? []).join(", "),
    });
    setAbierto(true);
  }

  function agregar(Tipo: "C" | "D" = "C") {
    setEditando(null);
    setForm({ ...VACIO, Tipo });
    setAbierto(true);
  }

  function agregarDebito(escrito: BilleteraEnCurso) {
    if (!billetera) return;
    setVuelta({ billetera, enCurso: escrito });
    setBilletera(null);
    agregar("D");
  }

  /** Cierra la ventana de la tarjeta y, si se vino de una billetera, vuelve a ella con la nueva ya elegida */
  function cerrarTarjeta(nueva?: number) {
    setAbierto(false);
    if (!vuelta) return;
    setEnCurso({ ...vuelta.enCurso, ...(nueva ? { origen: String(nueva) } : {}) });
    setBilletera(vuelta.billetera);
    setVuelta(null);
  }

  function cerrarBilletera() {
    setBilletera(null);
    setEnCurso(undefined);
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
    const separar = (v?: string) => (v ?? "").split(/[\s,;]+/).filter(Boolean);
    const anteriores = editando ? validar(numerosAnterioresSchema, { Numeros: separar(form.Anteriores) }) : null;
    const cuentas = editando ? validar(cuentasSchema, { Cuentas: credito ? [] : separar(form.Cuentas) }) : null;
    if (editando && (!anteriores || !cuentas)) return;
    const previa = tarjetas.find((t) => t.Id === editando);
    const antes = previa?.NumerosAnteriores ?? [];
    const otra = tarjetas.find((t) => t.Id !== editando && t.Banco === datos.Banco && t.Cuentas?.some((c) => cuentas?.Cuentas.includes(c)));
    if (otra) return void toast.error(`Esa cuenta ya está en ${nombreTarjeta(otra)}`);
    setSaving(true);
    try {
      const guardada = await apiRequest<{ Id?: number }>(editando ? `/tarjetas/${editando}` : "/tarjetas", { method: editando ? "PUT" : "POST", token, body: datos });
      if (anteriores && anteriores.Numeros.join() !== antes.join()) await apiRequest(`/tarjetas/${editando}/numeros-anteriores`, { method: "PUT", token, body: anteriores });
      if (cuentas && cuentas.Cuentas.join() !== (previa?.Cuentas ?? []).join()) await apiRequest(`/tarjetas/${editando}/cuentas`, { method: "PUT", token, body: cuentas });
      toast.success(editando ? "Tarjeta actualizada" : "Tarjeta agregada", { description: nombreTarjeta(datos) });
      if (vuelta) {
        await cargar(); // la billetera necesita verla en su lista
        return cerrarTarjeta(datos.Tipo === "D" ? guardada.Id : undefined);
      }
      setAbierto(false);
      await cargar();
      setListo(true);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "No se pudo guardar");
    } finally {
      setSaving(false);
    }
  }

  async function eliminar(t: Tarjeta) {
    const que = t.Tipo === "B" ? "Billetera" : "Tarjeta";
    if (!(await confirmar(`¿Eliminar ${que.toLowerCase()}?`, `${t.Tipo === "B" ? nombreTarjeta(t) : `${t.Banco} · ${t.Alias} (•••• ${t.Ultimos4})`} se quitará de su Wallet. Sus gastos registrados se conservan. No se puede deshacer.`))) return;
    try {
      await apiRequest(`/tarjetas/${t.Id}`, { method: "DELETE", token });
      if (t.Id === useUI.getState().tarjetaPredeterminada) useUI.getState().setTarjetaPredeterminada(null);
      toast.success(`${que} eliminada`, { description: nombreTarjeta(t) });
      await refrescar("tarjetas", "transacciones");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "No se pudo eliminar");
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <Encabezado ancha titulo="Mis tarjetas y billeteras" detalle="Solo los últimos 4 dígitos. Nunca escriba el número completo, el CVV ni la clave."
        accion={
          <div className="grid shrink-0 grid-cols-2 gap-2 max-[359px]:[&_svg]:hidden sm:flex">
            <Button variant="outline" className="h-11 px-3 sm:px-5" disabled={!consulta.data} onClick={() => setBilletera("nueva")}><WalletCards /> Agregar billetera</Button>
            <Button className="h-11 px-3 sm:px-5" onClick={() => agregar()}><Plus /> Agregar tarjeta</Button>
          </div>
        } />

      {loading ? (
        <Skeleton className="h-80 w-full rounded-xl" />
      ) : error ? (
        <Card className="items-center p-10 text-center">
          <p className="text-sm text-destructive">{error}</p>
          <Button className="h-11" onClick={() => void cargar()}>Reintentar</Button>
        </Card>
      ) : tarjetas.length === 0 ? (
        <Card className="p-16 text-center text-sm text-muted-foreground">Aún no hay tarjetas ni billeteras. Agregue la primera.</Card>
      ) : (
        <WalletDetalle key={visita} inicial={Number(new URLSearchParams(search).get("tarjeta")) || null} tarjetas={tarjetas} onGasto={(t) => void navigate("/transacciones", { state: { tarjetaId: t.Id } })} onImportar={setImportar} onEdit={editar} onDelete={(t) => void eliminar(t)} onCambiar={setCambiar} />
      )}
      <div role="status">
        {listo && (
          <motion.div initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} className="flex items-center justify-center gap-2 text-muted-foreground">
            <CircleCheck className="size-6 text-positivo" aria-hidden="true" /> Listo
          </motion.div>
        )}
      </div>

      <Dialog open={abierto} onOpenChange={(a) => !a && cerrarTarjeta()}>
        <DialogContent className="max-h-seguro overflow-y-auto sm:max-w-lg"
          // Escape cierra primero la lista de bancos y despues la ventana
          onEscapeKeyDown={(e) => { if (document.querySelector('[role="combobox"][aria-expanded="true"]')) e.preventDefault(); }}>
          <DialogHeader>
            <DialogTitle>{editando ? "Editar tarjeta" : "Agregar tarjeta"}</DialogTitle>
            <DialogDescription>{form.Tipo === "D" ? "Nunca escriba el número completo, el CVV ni la clave." : "Con el día de corte y de pago de su estado de cuenta le avisamos cuánto pagar."}</DialogDescription>
          </DialogHeader>
          <form onSubmit={guardar} className="grid grid-cols-2 gap-x-3 gap-y-4 sm:gap-x-4">
            <div className="col-span-2 space-y-1.5">
              <Label htmlFor="Banco">Banco</Label>
              <CampoSugerencias id="Banco" value={form.Banco} opciones={BANCOS} onEscribir={(Banco) => setForm((f) => ({ ...f, Banco }))} onElegir={() => document.getElementById("Alias")?.focus()} required minLength={2} maxLength={60} placeholder="Escoja o escriba" />
            </div>
            <div className="min-w-0 space-y-1.5">
              <Label htmlFor="Alias">Alias</Label>
              <CampoSugerencias id="Alias" value={form.Alias} opciones={productos} onEscribir={(Alias) => setForm((f) => ({ ...f, Alias }))} onElegir={(p) => setForm((f) => ({ ...f, Tipo: p.tipo, Marca: p.marca ?? f.Marca }))} required minLength={2} maxLength={60} autoCapitalize="characters" placeholder={productos.length ? "Escoja o escriba" : undefined} className="uppercase placeholder:normal-case" />
            </div>
            <div className="min-w-0 space-y-1.5">
              <Label htmlFor="Ultimos4">Últimos 4 dígitos</Label>
              <Input {...campo("Ultimos4")} onChange={(e) => setForm((f) => ({ ...f, Ultimos4: e.target.value.replace(/\D/g, "").slice(0, 4) }))} required inputMode="numeric" pattern="\d{4}" maxLength={4} autoComplete="off" className="h-11" />
            </div>
            <div className="col-span-2 grid grid-cols-2 gap-x-3 gap-y-4 sm:grid-cols-3 sm:gap-x-4">
            <div className="min-w-0 space-y-1.5">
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
            <div className="min-w-0 space-y-1.5 max-sm:col-span-2">
              <Label htmlFor="Marca">Marca (opcional)</Label>
              <select {...campo("Marca")} className={SELECT}>
                <option value="">Sin especificar</option>
                <option value="VISA">Visa</option>
                <option value="MASTERCARD">Mastercard</option>
                <option value="AMEX">American Express</option>
              </select>
            </div>
            </div>
            <div className="col-span-2 flex justify-center rounded-2xl bg-muted/50 p-4">
              <VistaTarjeta t={{ Id: 0, Banco: form.Banco, Alias: form.Alias, Tipo: form.Tipo as Tarjeta["Tipo"], Ultimos4: form.Ultimos4, Marca: (form.Marca || null) as Tarjeta["Marca"], Moneda: form.Moneda } as Tarjeta} />
            </div>
            {form.Tipo === "C" && (
              <div className="col-span-2 grid grid-cols-2 gap-x-3 gap-y-4 sm:grid-cols-3 sm:gap-x-4">
                <div className="min-w-0 space-y-1.5 max-sm:col-span-2">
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
              </div>
            )}
            {editando && form.Tipo === "D" && (
              <div className="col-span-2 space-y-1.5">
                <Label htmlFor="Cuentas">Últimos dígitos de la cuenta (opcional)</Label>
                <Input {...campo("Cuentas")} inputMode="text" autoComplete="off" maxLength={60} aria-describedby="cuentas-ayuda" className="h-11" />
                <p id="cuentas-ayuda" className="text-xs text-muted-foreground">Los 3 o 4 últimos de su cuenta de ahorros, no de la tarjeta. Si cambia de cuenta, agregue la nueva separada por coma.</p>
              </div>
            )}
            {editando && (
              <div className="col-span-2 space-y-1.5">
                <Label htmlFor="Anteriores">Números anteriores (opcional)</Label>
                <Input {...campo("Anteriores")} inputMode="text" autoComplete="off" maxLength={70} aria-describedby="anteriores-ayuda" className="h-11" />
                <p id="anteriores-ayuda" className="text-xs text-muted-foreground">Si se la cambiaron por robo o renovación, los últimos 4 dígitos que tenía, separados por coma. Así se reconocen sus estados de cuenta antiguos.</p>
              </div>
            )}
            <Button type="button" variant="outline" disabled={saving} className="h-11" onClick={() => cerrarTarjeta()}>
              Cancelar
            </Button>
            <Button type="submit" disabled={saving} className="h-11">
              {saving ? "Guardando..." : editando ? "Guardar cambios" : "Agregar tarjeta"}
            </Button>
          </form>
        </DialogContent>
      </Dialog>
      <BilleteraForm billetera={billetera} tarjetas={tarjetas} enCurso={enCurso} onCerrar={cerrarBilletera} onAgregarDebito={agregarDebito} />
      <CambioTarjeta tarjeta={cambiar} onCerrar={() => setCambiar(null)} />
      <ImportarEstado tarjeta={importar} onCerrar={() => setImportar(null)} />
    </div>
  );
}
