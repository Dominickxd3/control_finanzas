import { useState, type FormEvent } from "react";
import { leerBoleta, motivoBoleta, MOTIVOS, plantillaSchema, type BoletaLeida, type Linea } from "@cf/shared";
import { CircleCheck, Loader2, Pencil, Plus, Trash2, TriangleAlert, X } from "lucide-react";
import { toast } from "sonner";

import { SubirPdf } from "@/components/subir-pdf";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { apiRequest } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { confirmar } from "@/lib/confirmar";
import { mensajeError, usePlantillas, useRefrescar } from "@/lib/data";
import { formatMoney } from "@/lib/format";
import type { PlantillaBoleta } from "@/lib/types";
import { validar } from "@/lib/validar";

/* Empresas cuya boleta usa nombres propios: que texto la identifica y que significa cada concepto. */

type Concepto = { id: number; Busca: string; Nombre: string; Adelanto: boolean };
let siguiente = 0;
const concepto = (c: Partial<Concepto> = {}): Concepto => ({ Busca: "", Nombre: "", Adelanto: false, ...c, id: siguiente++ });

export function Plantillas() {
  const { data, error } = usePlantillas();
  const token = useAuth((s) => s.token);
  const refrescar = useRefrescar();
  const [abierta, setAbierta] = useState<PlantillaBoleta | "nueva" | null>(null);

  async function eliminar(p: PlantillaBoleta) {
    if (!(await confirmar("¿Eliminar plantilla?", `Las boletas de ${p.Empresa} se leerán con la lectura general. Las ya guardadas no cambian.`))) return;
    try {
      await apiRequest(`/importaciones/plantillas/${p.Id}`, { method: "DELETE", token });
      toast.success("Plantilla eliminada", { description: p.Empresa });
      await refrescar("plantillas");
    } catch (e) {
      toast.error(mensajeError(e, "No se pudo eliminar"));
    }
  }

  return (
    <Card role="region" aria-label="Plantillas de boletas" className="gap-4 p-5 xl:p-6">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold">Plantillas de boletas</h2>
          <p className="text-sm text-muted-foreground">Solo para empresas cuya boleta no se lee bien.</p>
        </div>
        <Button variant="outline" className="h-11 shrink-0 px-4" onClick={() => setAbierta("nueva")}><Plus /> Nueva</Button>
      </div>
      {error ? <p className="text-sm text-destructive">{mensajeError(error, "No se pudo consultar")}</p>
        : !data?.length ? <p className="text-sm text-muted-foreground">Ninguna. Todas se leen con la lectura general.</p>
        : (
          <ul className="divide-y divide-border">
            {data.map((p) => (
              <li key={p.Id} className="flex items-center gap-1 py-2 first:pt-0 last:pb-0">
                <div className="min-w-0 flex-1 text-sm">
                  <p className="truncate font-medium" title={p.Empresa}>{p.Empresa}</p>
                  <p className="text-xs text-muted-foreground">{p.Conceptos.length} {p.Conceptos.length === 1 ? "concepto propio" : "conceptos propios"}</p>
                </div>
                <Button variant="ghost" size="icon" className="size-11" aria-label={`Editar ${p.Empresa}`} onClick={() => setAbierta(p)}><Pencil /></Button>
                <Button variant="ghost" size="icon" className="size-11" aria-label={`Eliminar ${p.Empresa}`} onClick={() => void eliminar(p)}><Trash2 /></Button>
              </li>
            ))}
          </ul>
        )}
      <Dialog open={!!abierta} onOpenChange={(a) => !a && setAbierta(null)}>
        <DialogContent className="max-h-seguro grid-rows-[auto_minmax(0,1fr)_auto] sm:max-w-xl">
          {abierta && <Editor key={abierta === "nueva" ? "nueva" : abierta.Id} plantilla={abierta === "nueva" ? null : abierta} onCerrar={() => setAbierta(null)} />}
        </DialogContent>
      </Dialog>
    </Card>
  );
}

function Editor({ plantilla, onCerrar }: { plantilla: PlantillaBoleta | null; onCerrar: () => void }) {
  const token = useAuth((s) => s.token);
  const refrescar = useRefrescar();
  const [Empresa, setEmpresa] = useState(plantilla?.Empresa ?? "");
  const [Detecta, setDetecta] = useState(plantilla?.Detecta ?? "");
  const [conceptos, setConceptos] = useState<Concepto[]>(() => plantilla?.Conceptos.map((c) => concepto(c)) ?? []);
  const [hoja, setHoja] = useState<Linea[] | null>(null);
  const [guardando, setGuardando] = useState(false);
  const datos = { Empresa, Detecta, Conceptos: conceptos.map(({ Busca, Nombre, Adelanto }) => ({ Busca, Nombre, ...(Adelanto ? { Adelanto: true as const } : {}) })) };
  const cambiar = (id: number, dato: Partial<Concepto>) => setConceptos((l) => l.map((c) => (c.id === id ? { ...c, ...dato } : c)));
  // Mientras se escribe, la boleta de prueba se vuelve a leer con lo que ya esta completo
  const aplicable = plantillaSchema.safeParse({ ...datos, Conceptos: datos.Conceptos.filter((c) => c.Busca.trim().length > 1 && c.Nombre.trim().length > 1) });
  const leida = hoja && leerBoleta(hoja, new Date(), aplicable.success ? [aplicable.data] : []);

  async function guardar(e: FormEvent) {
    e.preventDefault();
    const dto = validar(plantillaSchema, datos);
    if (!dto) return;
    setGuardando(true);
    try {
      await apiRequest(`/importaciones/plantillas${plantilla ? `/${plantilla.Id}` : ""}`, { method: plantilla ? "PUT" : "POST", body: dto, token });
      toast.success("Plantilla guardada", { description: dto.Empresa });
      await refrescar("plantillas");
      onCerrar();
    } catch (err) {
      toast.error(mensajeError(err, "No se pudo guardar"));
      setGuardando(false);
    }
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>{plantilla ? "Editar plantilla" : "Nueva plantilla"}</DialogTitle>
        <DialogDescription>Cómo reconocer la boleta de una empresa y qué significa cada descuento.</DialogDescription>
      </DialogHeader>
      <div className="-mx-2 flex flex-col gap-5 overflow-y-auto px-2 pb-1">
        <form id="plantilla" onSubmit={(e) => void guardar(e)} className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="pl-empresa">Empresa</Label>
            <Input id="pl-empresa" required minLength={2} maxLength={60} autoComplete="off" className="h-11" value={Empresa} onChange={(e) => setEmpresa(e.target.value)} />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="pl-detecta">Texto que siempre trae su boleta</Label>
            <Input id="pl-detecta" required minLength={4} maxLength={80} autoComplete="off" placeholder="Su razón social o su RUC" aria-describedby="pl-detecta-nota" className="h-11" value={Detecta} onChange={(e) => setDetecta(e.target.value)} />
            <p id="pl-detecta-nota" className="text-xs text-muted-foreground">No ponga datos de un trabajador: lo usan todas las boletas de la empresa.</p>
          </div>
          <fieldset className="flex flex-col gap-3">
            <legend className="mb-2 text-sm font-semibold">Descuentos con nombre propio</legend>
            {conceptos.map((c, i) => (
              <div key={c.id} className="entra rounded-xl border border-border p-3">
                <div className="flex items-start gap-2">
                  <div className="grid min-w-0 flex-1 gap-2 sm:grid-cols-2">
                    <Input aria-label={`Cómo lo llama la boleta ${i + 1}`} placeholder="En la boleta dice" required minLength={2} maxLength={60} className="h-11" value={c.Busca} onChange={(e) => cambiar(c.id, { Busca: e.target.value })} />
                    <Input aria-label={`Qué significa ${i + 1}`} placeholder="Significa" required minLength={2} maxLength={40} className="h-11" value={c.Nombre} onChange={(e) => cambiar(c.id, { Nombre: e.target.value })} />
                  </div>
                  <Button type="button" variant="ghost" size="icon" className="size-11 shrink-0" aria-label={`Quitar ${c.Busca || "concepto"}`} onClick={() => setConceptos((l) => l.filter((x) => x.id !== c.id))}><X /></Button>
                </div>
                <label className="mt-1 flex min-h-11 cursor-pointer items-center gap-3 text-sm">
                  <input type="checkbox" checked={c.Adelanto} onChange={(e) => cambiar(c.id, { Adelanto: e.target.checked })} className="size-5 shrink-0 accent-primary" /> Es dinero que ya recibió antes
                </label>
              </div>
            ))}
            {conceptos.length < 60 && <Button type="button" variant="outline" className="h-11 self-start px-4" onClick={() => setConceptos((l) => [...l, concepto()])}><Plus /> Agregar descuento</Button>}
          </fieldset>
        </form>
        <section aria-label="Probar" className="flex flex-col gap-3 border-t border-border pt-4">
          <h3 className="text-sm font-semibold">Probar con una boleta</h3>
          {leida ? <Prueba b={leida} onOtra={() => setHoja(null)} onUsar={(Busca) => setConceptos((l) => [...l, concepto({ Busca })])} usados={conceptos.map((c) => c.Nombre)} /> : <SubirPdf prueba onLineas={setHoja} />}
        </section>
      </div>
      <DialogFooter className="flex-row gap-2">
        <Button type="button" variant="outline" className="h-11 flex-1" disabled={guardando} onClick={onCerrar}>Cancelar</Button>
        <Button type="submit" form="plantilla" className="h-11 flex-1" disabled={guardando}>{guardando && <Loader2 className="animate-spin" />} Guardar</Button>
      </DialogFooter>
    </>
  );
}

function Prueba({ b, usados, onUsar, onOtra }: { b: BoletaLeida; usados: string[]; onUsar: (nombre: string) => void; onOtra: () => void }) {
  const motivo = motivoBoleta(b);
  return (
    <div className="flex flex-col gap-3 text-sm">
      <p role="status" className={motivo ? "flex gap-2 text-destructive" : "flex gap-2 text-positivo"}>
        {motivo ? <TriangleAlert className="mt-px size-4 shrink-0" aria-hidden="true" /> : <CircleCheck className="mt-px size-4 shrink-0" aria-hidden="true" />}
        {motivo ? MOTIVOS[motivo] : "Suma lo mismo que la boleta"}{b.Empresa ? ` · reconocida como ${b.Empresa}` : " · sin reconocer la empresa"}
      </p>
      <ul className="divide-y divide-border border-y border-border">
        {b.Descuentos.map((d) => (
          <li key={d.Nombre} className="flex min-h-11 items-center gap-2 py-1">
            <span className="min-w-0 flex-1 truncate" title={d.Nombre}>{d.Nombre}{d.Adelanto && <span className="text-muted-foreground"> · ya recibido</span>}</span>
            <span className="tabular-nums">{formatMoney(d.Monto)}</span>
            {!usados.includes(d.Nombre) && <Button type="button" variant="ghost" size="icon" className="size-11 shrink-0" aria-label={`Dar otro nombre a ${d.Nombre}`} onClick={() => onUsar(d.Nombre)}><Pencil /></Button>}
          </li>
        ))}
        {!b.Descuentos.length && <li className="py-3 text-muted-foreground">No se encontraron descuentos.</li>}
      </ul>
      <Button type="button" variant="outline" className="h-11 self-start px-4" onClick={onOtra}>Probar otra</Button>
    </div>
  );
}
