/* Archivos del reporte. Se arman en el navegador: los datos no salen del equipo.
   Las bibliotecas se cargan recien al exportar. */
import type { Reporte } from "@/lib/reporte";
import { formatMoney } from "@/lib/format";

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
          { value: f.descripcion }, { value: f.categoria }, { value: f.tipo }, { value: f.medio },
          monto(f.tipo === "Gasto" ? -f.monto : f.monto),
        ]),
      ],
    },
  ]).toBlob();
  descargar(blob, archivo(r, "xlsx"));
}

export async function exportarPdf(r: Reporte, usuario: string) {
  const [{ jsPDF }, { default: tabla }] = await Promise.all([import("jspdf"), import("jspdf-autotable")]);
  const doc = new jsPDF();
  const negro: [number, number, number] = [0, 0, 0];
  let y = 0;
  const comun = {
    theme: "grid" as const, margin: { left: 14, right: 14 },
    styles: { fontSize: 9, cellPadding: 2 }, headStyles: { fillColor: negro, textColor: 255 },
    didDrawPage: ({ cursor }: { cursor: { y: number } | null }) => { y = cursor?.y ?? y; },
  };
  doc.setFontSize(16).setFont("helvetica", "bold").text("Reporte de finanzas", 14, 18);
  doc.setFontSize(10).setFont("helvetica", "normal").text(`${usuario} · del ${dia(r.desde)} al ${dia(r.hasta)}`, 14, 25);
  tabla(doc, {
    ...comun, startY: 31, head: [["Ingresos", "Gastos", "Balance"]], body: [[r.ingresos, r.gastos, r.balance].map(formatMoney)],
    bodyStyles: { fontStyle: "bold", fontSize: 12 },
  });
  for (const [nombre, lista] of [["Gastos por categoría", r.categorias], ["Gastos por medio de pago", r.medios]] as const) {
    if (!lista.length) continue;
    tabla(doc, { ...comun, startY: y + 6, head: [[nombre, "Movimientos", "Total"]], body: lista.map((g) => [g.nombre, g.cuantos, formatMoney(g.total)]), columnStyles: { 1: { halign: "right" }, 2: { halign: "right" } } });
  }
  tabla(doc, {
    ...comun, startY: y + 6, head: [["Fecha", "Descripción", "Categoría", "Pagado con", "Monto"]],
    body: r.filas.map((f) => [dia(f.fecha), f.descripcion, f.categoria, f.medio, `${f.tipo === "Gasto" ? "-" : "+"}${formatMoney(f.monto)}`]),
    columnStyles: { 4: { halign: "right", cellWidth: 32 } },
  });
  const paginas = doc.getNumberOfPages();
  for (let i = 1; i <= paginas; i++) doc.setPage(i).setFontSize(8).text(`Página ${i} de ${paginas}`, 196, 290, { align: "right" });
  descargar(doc.output("blob"), archivo(r, "pdf"));
}
