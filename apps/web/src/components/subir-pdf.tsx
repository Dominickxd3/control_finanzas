import { useId, useState, type FormEvent } from "react";
import type { Linea } from "@cf/shared";
import { FileUp, Loader2, LockKeyhole, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { mensajeError } from "@/lib/data";
import { avisarError } from "@/lib/errores";
import { leerHoja } from "@/lib/excel";
import { leerPdf, PdfConClave } from "@/lib/pdf";
import { cn } from "@/lib/utils";

/** Elegir o soltar un PDF (y, con `excel`, tambien .xlsx o .csv). Si tiene contrasena la pide; se usa solo para abrirlo aqui. */
export function SubirPdf({ onLineas, excel = false }: { onLineas: (lineas: Linea[]) => void; excel?: boolean }) {
  const id = useId();
  const [archivo, setArchivo] = useState<File | null>(null);
  const [clave, setClave] = useState("");
  const [pideClave, setPideClave] = useState(false);
  const [leyendo, setLeyendo] = useState(false);
  const [encima, setEncima] = useState(false);
  const [error, setError] = useState("");

  async function leer(f: File, contrasena?: string) {
    setArchivo(f);
    setLeyendo(true);
    setError("");
    try {
      const lineas = excel && /\.(?:xlsx?|csv)$/i.test(f.name) ? await leerHoja(f) : await leerPdf(f, contrasena);
      setClave("");
      onLineas(lineas);
    } catch (e) {
      if (e instanceof PdfConClave) {
        setPideClave(true);
        if (contrasena) setError(e.message);
      } else {
        setPideClave(false);
        setError(mensajeError(e, "No se pudo leer el archivo"));
        avisarError(e);
      }
    } finally {
      setLeyendo(false);
    }
  }

  function abrir(e: FormEvent) {
    e.preventDefault();
    e.stopPropagation();
    if (archivo) void leer(archivo, clave);
  }

  return (
    <div className="flex flex-col gap-3">
      {pideClave && archivo ? (
        <form onSubmit={abrir} className="entra flex flex-col gap-2 rounded-xl border border-border p-4">
          <Label htmlFor={`${id}-clave`} className="font-semibold"><LockKeyhole className="size-4" aria-hidden="true" /> Contraseña del PDF</Label>
          <Input id={`${id}-clave`} type="password" autoComplete="off" autoFocus required value={clave} onChange={(e) => setClave(e.target.value)} className="h-12" />
          <p className="text-xs text-muted-foreground">Es la que le dio su banco o empresa para abrir el archivo. No se guarda.</p>
          <div className="mt-1 flex gap-2">
            <Button type="button" variant="outline" className="h-11 flex-1" onClick={() => { setPideClave(false); setClave(""); setError(""); }}>Otro archivo</Button>
            <Button type="submit" className="h-11 flex-1" disabled={leyendo}>{leyendo && <Loader2 className="animate-spin" />} Abrir</Button>
          </div>
        </form>
      ) : (
        <label
          onDragOver={(e) => { e.preventDefault(); setEncima(true); }}
          onDragLeave={() => setEncima(false)}
          onDrop={(e) => { e.preventDefault(); setEncima(false); const f = e.dataTransfer.files[0]; if (f) void leer(f); }}
          className={cn(
            "flex min-h-44 cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-border p-6 text-center transition-colors focus-within:ring-2 focus-within:ring-ring hover:bg-muted/60",
            encima && "border-primary bg-muted",
          )}
        >
          <input type="file" accept={excel ? "application/pdf,.pdf,.xlsx,.csv" : "application/pdf,.pdf"} aria-label={excel ? "Elegir archivo PDF o Excel" : "Elegir archivo PDF"} className="sr-only" disabled={leyendo}
            onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void leer(f); }} />
          {leyendo ? <Loader2 className="size-8 animate-spin" aria-hidden="true" /> : <FileUp className="size-8" aria-hidden="true" />}
          <span className="font-semibold">{leyendo ? "Leyendo el archivo..." : excel ? "Elija su PDF o Excel, o suéltelo aquí" : "Elija su PDF o suéltelo aquí"}</span>
          <span className="text-xs text-muted-foreground">Hasta 15 MB. Puede tener contraseña.</span>
        </label>
      )}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <p className="flex gap-2 text-xs text-muted-foreground">
        <ShieldCheck className="mt-px size-4 shrink-0" aria-hidden="true" />
        Se lee en este equipo. El archivo no se envía ni se guarda.
      </p>
    </div>
  );
}
