/* Dibujo propio para el inicio de sesion: finanzas en linea, tarjetas y grafico. Solo decorativo.
   Las animaciones estan en index.css (.escena-*) y se apagan si el equipo pide menos movimiento. */

const LINEA = "stroke-zinc-300 dark:stroke-zinc-700";
const MARCAS: [number, number, "x" | "o" | "-"][] = [
  [90, 60, "o"], [250, 90, "x"], [330, 50, "-"], [420, 110, "o"], [520, 60, "x"], [70, 190, "-"], [545, 190, "o"],
  [230, 170, "o"], [390, 180, "x"], [60, 330, "x"], [550, 330, "-"], [55, 480, "o"], [555, 470, "x"], [70, 620, "-"],
  [540, 610, "o"], [160, 690, "x"], [300, 725, "o"], [440, 695, "-"],
];
const BARRAS = [46, 74, 58, 96, 82, 122];
/** Une la punta de cada barra, un poco mas arriba */
const TENDENCIA = `M${BARRAS.map((alto, i) => `${157 + i * 57} ${427 - alto}`).join("L")}`;

function Tarjeta({ x, y, color }: { x: number; y: number; color: string }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <rect width="230" height="145" rx="14" fill={color} />
      <path d="M0 92 C60 106 110 70 230 88" fill="none" stroke="white" strokeOpacity="0.25" strokeWidth="5" />
      <rect x="18" y="44" width="32" height="24" rx="4" fill="#e3d59a" />
      <rect x="18" y="17" width="66" height="9" rx="4.5" fill="white" fillOpacity="0.9" />
      {[0, 1, 2, 3].map((i) => <circle key={i} cx={22 + i * 11} cy="122" r="3" fill="white" />)}
      <rect x="66" y="117" width="36" height="9" rx="4.5" fill="white" fillOpacity="0.9" />
    </g>
  );
}

export function Ilustracion() {
  return (
    <svg viewBox="0 0 610 760" className="size-full" aria-hidden="true">
      <g fill="none" className={`${LINEA} escena-fondo`} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
        {MARCAS.map(([x, y, tipo]) =>
          tipo === "o" ? (
            <circle key={`${x}-${y}`} cx={x} cy={y} r="5" />
          ) : (
            <path key={`${x}-${y}`} d={tipo === "-" ? `M${x - 8} ${y}h16` : `M${x - 5} ${y - 5}l10 10m0-10l-10 10`} />
          ),
        )}
        {/* Monedas: cae una tras otra */}
        <ellipse cx="150" cy="96" rx="34" ry="12" className="escena-moneda" />
        <ellipse cx="150" cy="112" rx="34" ry="12" />
        <path d="M116 112v16c0 7 15 12 34 12s34-5 34-12v-16M116 128v16c0 7 15 12 34 12s34-5 34-12v-16" />
        {/* Calendario */}
        <path d="M440 135h72v64h-72zM440 155h72M458 126v16M494 126v16M456 170h8M472 170h8M488 170h8M456 184h8M472 184h8" />
        {/* Meta */}
        <circle cx="105" cy="650" r="36" /><circle cx="105" cy="650" r="21" /><circle cx="105" cy="650" r="6" />
        {/* Recibo */}
        <path d="M470 620h62v84l-10-7-10 7-11-7-10 7-11-7-10 7zM484 640h34M484 655h34M484 670h20" />
      </g>

      {/* Ventana con el flujo de caja */}
      <g className="fill-white stroke-zinc-300 dark:fill-zinc-900 dark:stroke-zinc-700" strokeWidth="2">
        <rect x="105" y="235" width="400" height="250" rx="18" />
      </g>
      <g className="fill-zinc-300 dark:fill-zinc-700">
        <circle cx="130" cy="259" r="5" /><circle cx="147" cy="259" r="5" /><circle cx="164" cy="259" r="5" />
        <rect x="130" y="284" width="110" height="10" rx="5" />
      </g>
      <path d="M130 445H480M130 400H480M130 355H480" className="stroke-zinc-200 dark:stroke-zinc-800" strokeWidth="1.5" />
      {BARRAS.map((alto, i) => (
        <rect key={i} x={142 + i * 57} y={445 - alto} width="30" height={alto} rx="6" style={{ animationDelay: `${i * 0.12}s` }}
          className={`escena-barra ${i === BARRAS.length - 1 ? "fill-positivo" : "fill-black dark:fill-zinc-300"}`} />
      ))}
      <path d={TENDENCIA} pathLength={100} fill="none" className="escena-linea stroke-positivo" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
      <circle r="6" cx="442" cy="305" className="escena-punto fill-positivo" />

      {/* Tarjetas */}
      <g className="escena-tarjeta"><Tarjeta x={145} y={455} color="#7d6430" /></g>
      <g className="escena-tarjeta" style={{ animationDelay: "-3s" }}><Tarjeta x={230} y={505} color="#18181b" /></g>
    </svg>
  );
}
