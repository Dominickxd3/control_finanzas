import { useId, useState, type FormEvent } from "react";
import type { Linea } from "@cf/shared";
import { FileUp, Loader2, LockKeyhole, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { mensajeError } from "@/lib/data";
import { avisarError } from "@/lib/errores";
import { leerHoja } from "@/lib/excel";
import { anotarImportacion, esHoja } from "@/lib/importaciones";
import { leerPdf, PdfConClave } from "@/lib/pdf";
import { cn } from "@/lib/utils";

/** Uno de los archivos elegidos: lo que dice o por que no se pudo leer */
export type Leido = { nombre: string; lineas?: Linea[]; error?: string };
type Cola = { faltan: File[]; leidos: Leido[] };

/**
 * Elegir o soltar un PDF (y, con `excel`, tambien .xlsx o .csv). Si tiene contrasena la pide; se usa solo para abrirlo aqui.
 * Con `onVarios` acepta muchos a la vez, y la misma contrasena se prueba en los siguientes.
 */
export function SubirPdf({ onLineas, onVarios, excel = false, prueba = false }: { /** El segundo es el nombre del archivo */ onLineas: (lineas: Linea[], nombre: string) => void; /** El administrador prueba una plantilla: no se anota */ prueba?: boolean; onVarios?: (leidos: Leido[]) => void; excel?: boolean }) {
  const id = useId();
  const [cola, setCola] = useState<Cola | null>(null);
  const [clave, setClave] = useState("");
  const [leyendo, setLeyendo] = useState(false);
  const [encima, setEncima] = useState(false);
  const [error, setError] = useState("");

  async function leer({ faltan, leidos }: Cola, contrasena?: string) {
    setLeyendo(true);
    setError("");
    const hechos = [...leidos];
    let quedan = faltan;
    try {
      for (; quedan.length; quedan = quedan.slice(1)) {
        const f = quedan[0];
        try {
          hechos.push({ nombre: f.name, lineas: excel && esHoja(f.name) ? await leerHoja(f) : await leerPdf(f, contrasena) });
        } catch (e) {
          if (e instanceof PdfConClave) {
            setCola({ faltan: quedan, leidos: hechos });
            if (contrasena) setError(e.message);
            return;
          }
          avisarError(e);
          if (!prueba) anotarImportacion(f.name, { Tipo: excel ? "ESTADO" : "BOLETA", Motivo: "ILEGIBLE", Leidos: 0 });
          hechos.push({ nombre: f.name, error: mensajeError(e, "No se pudo leer el archivo") });
        }
      }
      setCola(null);
      setClave("");
      const buenos = hechos.flatMap((h) => h.lineas ?? []);
      if (!buenos.length) setError(hechos[0]?.error ?? "No se pudo leer el archivo");
      else if (hechos.length > 1) onVarios?.(hechos);
      else onLineas(buenos, hechos[0].nombre);
    } finally {
      setLeyendo(false);
    }
  }
  const elegir = (lista: FileList | null) => { const archivos = [...(lista ?? [])].slice(0, onVarios ? 24 : 1); if (archivos.length) void leer({ faltan: archivos, leidos: [] }); };

  function abrir(e: FormEvent) {
    e.preventDefault();
    e.stopPropagation();
    if (cola) void leer(cola, clave);
  }

  return (
    <div className="flex flex-col gap-3">
      {cola ? (
        <form onSubmit={abrir} className="entra flex flex-col gap-2 rounded-xl border border-border p-4">
          <Label htmlFor={`${id}-clave`} className="font-semibold"><LockKeyhole className="size-4" aria-hidden="true" /> Contraseña del PDF</Label>
          <Input id={`${id}-clave`} type="password" autoComplete="off" autoFocus required value={clave} onChange={(e) => setClave(e.target.value)} className="h-12" />
          <p className="text-xs text-muted-foreground">Es la que le dio su banco o empresa para abrir el archivo. No se guarda.{cola.faltan.length + cola.leidos.length > 1 && <span className="mt-1 block truncate" title={cola.faltan[0].name}>Para {cola.faltan[0].name}</span>}</p>
          <div className="mt-1 flex gap-2">
            <Button type="button" variant="outline" className="h-11 flex-1" onClick={() => { setCola(null); setClave(""); setError(""); }}>Otro archivo</Button>
            <Button type="submit" className="h-11 flex-1" disabled={leyendo}>{leyendo && <Loader2 className="animate-spin" />} Abrir</Button>
          </div>
        </form>
      ) : (
        <label
          onDragOver={(e) => { e.preventDefault(); setEncima(true); }}
          onDragLeave={() => setEncima(false)}
          onDrop={(e) => { e.preventDefault(); setEncima(false); elegir(e.dataTransfer.files); }}
          className={cn(
            "flex min-h-44 cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-border p-6 text-center transition-colors focus-within:ring-2 focus-within:ring-ring hover:bg-muted/60",
            encima && "border-primary bg-muted",
          )}
        >
          <input type="file" accept={excel ? "application/pdf,.pdf,.xlsx,.csv" : "application/pdf,.pdf"} aria-label={excel ? "Elegir archivo PDF o Excel" : "Elegir archivo PDF"} className="sr-only" disabled={leyendo} multiple={!!onVarios}
            onChange={(e) => { elegir(e.target.files); e.target.value = ""; }} />
          {leyendo ? <Loader2 className="size-8 animate-spin" aria-hidden="true" /> : <FileUp className="size-8" aria-hidden="true" />}
          <span className="font-semibold">{leyendo ? "Leyendo el archivo..." : excel ? "Elija su PDF o Excel, o suéltelo aquí" : "Elija su PDF o suéltelo aquí"}</span>
          <span className="text-xs text-muted-foreground">{onVarios ? "Puede elegir varios a la vez. Hasta 15 MB cada uno, con o sin contraseña." : "Hasta 15 MB. Puede tener contraseña."}</span>
        </label>
      )}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <p className="flex gap-2 text-xs text-muted-foreground">
        <ShieldCheck className="mt-px size-4 shrink-0" aria-hidden="true" />
        Se lee en este equipo. El archivo no se envía ni se guarda{prueba ? "." : "; solo se anota si se pudo leer, sin montos."}
      </p>
    </div>
  );
}
