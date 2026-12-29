/* Archivos del reporte. Se arman en el navegador: los datos no salen del equipo.
   Las bibliotecas se cargan recien al exportar. */
import type { Reporte } from "@/lib/reporte";

const dia = (f: string) => f.split("-").reverse().join("/");

function descargar(blob: Blob, nombre: string) {
  const url = URL.createObjectURL(blob);
  Object.assign(document.createElement("a"), { href: url, download: nombre }).click();
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
const archivo = (r: Reporte, ext: string) => `finanzas_${r.desde}_a_${r.hasta}.${ext}`;

export async function exportarExcel(r: Reporte) {
  const { default: escribir } = await import("write-excel-file/browser");
  const titulo = (value: string) => ({ value, fontWeight: "bold" as const, backgroundColor: "#000000", textColor: "#ffffff" });
  const monto = (value: number) => ({ value, type: Number, format: "#,##0.00" });
  const grupos = (nombre: string, lista: Reporte["categorias"]) => [
    [titulo(nombre), titulo("Movimientos"), titulo("Total S/")],
    ...lista.map((g) => [{ value: g.nombre }, { value: g.cuantos, type: Number }, monto(g.total)]),
  ];
  const blob = await escribir([
    {
      sheet: "Resumen",
      columns: [{ width: 34 }, { width: 14 }, { width: 16 }],
      data: [
        [{ value: `Reporte del ${dia(r.desde)} al ${dia(r.hasta)}`, fontWeight: "bold" as const }],
        [],
        [{ value: "Ingresos" }, null, monto(r.ingresos)],
        [{ value: "Gastos" }, null, monto(r.gastos)],
        [{ value: "Balance", fontWeight: "bold" as const }, null, { ...monto(r.balance), fontWeight: "bold" as const }],
        [],
        ...grupos("Gastos por categoría", r.categorias),
        [],
        ...grupos("Gastos por medio de pago", r.medios),
      ],
    },
    {
      sheet: "Movimientos",
      stickyRowsCount: 1,
      columns: [{ width: 12 }, { width: 40 }, { width: 20 }, { width: 10 }, { width: 28 }, { width: 14 }],
      data: [
        ["Fecha", "Descripción", "Categoría", "Tipo", "Pagado con", "Monto S/"].map(titulo),
        ...r.filas.map((f) => [
          { value: new Date(`${f.fecha}T00:00:00Z`), type: Date, format: "dd/mm/yyyy" },
          { value: f.descripcion }, { value: f.categoria }, { value: f.tipo === "Gasto" && f.monto < 0 ? "Devolución" : f.tipo }, { value: f.medio },
          monto(f.tipo === "Gasto" ? -f.monto : f.monto),
        ]),
      ],
    },
  ]).toBlob();
  descargar(blob, archivo(r, "xlsx"));
}

export async function exportarPdf(r: Reporte, usuario: string) {
  const { crearPdf } = await import("@/lib/pdf-reporte");
  descargar(crearPdf(r, usuario), archivo(r, "pdf"));
}
