/** PDF minimo de una hoja: cada texto en su posicion */
export function pdf(textos: [number, number, string][]) {
  const cuerpo = textos.map(([x, y, t]) => `BT /F1 10 Tf ${x} ${y} Td (${t.replace(/[()\\]/g, "\\$&")}) Tj ET`).join("\n");
  const objetos = [
    "<< /Type /Catalog /Pages 2 0 R >>", "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 600 800] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${cuerpo.length} >>\nstream\n${cuerpo}\nendstream`, "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let s = "%PDF-1.4\n";
  const donde = objetos.map((o, i) => { const en = s.length; s += `${i + 1} 0 obj\n${o}\nendobj\n`; return en; });
  const xref = s.length;
  s += `xref\n0 6\n0000000000 65535 f \n${donde.map((d) => `${String(d).padStart(10, "0")} 00000 n \n`).join("")}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return { name: "prueba.pdf", mimeType: "application/pdf", buffer: Buffer.from(s, "latin1") };
}

/** Un texto por linea */
export const pdfDe = (lineas: string[]) => pdf(lineas.map((t, i) => [40, 760 - i * 20, t]));
