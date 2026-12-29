import type { Diseno } from "@/lib/tarjetas-catalogo";

/* Dibujos propios, inspirados en cada tarjeta. No son las imagenes ni los logos de los bancos. */

const LIENZO = { viewBox: "0 0 320 202", fill: "none", className: "absolute inset-0 size-full", "aria-hidden": true } as const;

/* Puntos en filas alternadas bajo la curva, con brillo desigual */
const curva = (x: number) => 100 + 13 * Math.sin(((x + 80) / 320) * Math.PI * 2) * (x < 160 ? 1 : 1.45);
const PUNTOS = Array.from({ length: 15 }, (_, fila) =>
  Array.from({ length: 20 }, (_, col) => ({ x: 10 + col * 16 + (fila % 2) * 8, y: 84 + fila * 8, tono: [0.6, 0.25, 0.5, 0.18, 0.4, 0.7, 0.3][(fila * 5 + col * 3) % 7] })),
).flat().filter((p) => p.y > curva(p.x) + 8 && !(p.x < 112 && p.y > 166 && p.y < 190));

/** Dos cintas que se cruzan sobre la trama de puntos. */
function Ondas({ id, acento }: { id: string; acento: string }) {
  return (
    <svg {...LIENZO}>
      <defs>
        <linearGradient id={`${id}-sube`} x1="99" x2="185" gradientUnits="userSpaceOnUse">
          <stop stopColor={acento} stopOpacity="0" /><stop offset="0.7" stopColor={acento} /><stop offset="1" stopColor={acento} />
        </linearGradient>
        <linearGradient id={`${id}-baja`} x1="41" x2="275" gradientUnits="userSpaceOnUse">
          <stop stopColor={acento} stopOpacity="0" /><stop offset="0.3" stopColor={acento} /><stop offset="0.78" stopColor={acento} /><stop offset="1" stopColor={acento} stopOpacity="0" />
        </linearGradient>
        <linearGradient id={`${id}-sombra`} x1="60" y1="100" x2="120" y2="202" gradientUnits="userSpaceOnUse">
          <stop stopOpacity="0.16" /><stop offset="1" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d="M0 109C60 123 108 119 160 99C205 81 262 74 320 90V202H0Z" fill={`url(#${id}-sombra)`} />
      {PUNTOS.map((p) => <ellipse key={`${p.x}-${p.y}`} cx={p.x} cy={p.y} rx="2.3" ry="1.8" fill="#fff" opacity={p.tono} />)}
      <path d="M99 117C122 113 140 105 160 96C205 77 262 71 320 87V92C262 78 210 84 164 102C142 111 124 118 99 122Z" fill={`url(#${id}-sube)`} />
      <path d="M41 59C85 72 122 84 160 97C200 111 232 117 275 116V121C228 123 194 115 156 102C118 89 82 78 41 66Z" fill={`url(#${id}-baja)`} />
    </svg>
  );
}

/* Azar repetible: el dibujo sale siempre igual */
const azar = (n: number) => { const v = Math.sin(n * 127.1) * 43758.5453; return v - Math.floor(v); };
const f = (n: number) => n.toFixed(1);
/** Borde de la pluma, de abajo (0) a arriba a la derecha (1) */
function borde(t: number): [number, number] {
  const p = [[132, 206], [176, 150], [84, 92], [212, 62], [262, -14]];
  const b = [1, 4, 6, 4, 1].map((c, i) => c * (1 - t) ** (4 - i) * t ** i);
  return [b.reduce((s, v, i) => s + v * p[i][0], 0), b.reduce((s, v, i) => s + v * p[i][1], 0)];
}
const HEBRAS = Array.from({ length: 190 }, (_, i) => {
  const t = 0.02 + 0.96 * (i / 189);
  const [x, y] = borde(t);
  const largo = 10 + azar(i) * 34 * Math.sin(Math.PI * Math.min(1, t * 1.15));
  // Abajo salen hacia la izquierda; arriba se curvan hacia lo alto
  const giro = Math.PI * (1.12 + 0.42 * t) + (azar(i + 400) - 0.5) * 0.35;
  const [dx, dy] = [Math.cos(giro) * largo, Math.sin(giro) * largo];
  return {
    d: `M${f(x + 46)} ${f(y + 34)}C${f(x + 22)} ${f(y + 24)} ${f(x + 4)} ${f(y + 12)} ${f(x)} ${f(y)}S${f(x + dx * 0.55 - 5)} ${f(y + dy * 0.6)} ${f(x + dx)} ${f(y + dy)}`,
    ancho: 0.5 + azar(i + 90) * 1.3,
    color: t < 0.42 + azar(i + 7) * 0.3 ? "#34358a" : "#19a0b0",
  };
});
const VETAS = Array.from({ length: 44 }, (_, i) => {
  const t = i / 43;
  const [x, y] = borde(t);
  return { d: `M${f(x + 8)} ${f(y + 6)}C${f(x + 50)} ${f(y + 22 + azar(i) * 26)} ${f(x + 80)} ${f(y + 60)} ${f(x + 84 + azar(i + 5) * 60)} ${f(y + 130)}`, tono: 0.1 + azar(i + 30) * 0.28 };
});
const MASA = `M${Array.from({ length: 41 }, (_, i) => borde(i / 40).map(f).join(" ")).join("L")}L326 -14V206Z`;

function Plumas({ id }: { id: string }) {
  return (
    <svg {...LIENZO}>
      <defs>
        <linearGradient id={`${id}-masa`} x1="140" y1="178" x2="262" y2="120" gradientUnits="userSpaceOnUse">
          <stop stopColor="#2f2f83" /><stop offset="0.42" stopColor="#30458f" /><stop offset="0.68" stopColor="#157f94" /><stop offset="1" stopColor="#0f8797" />
        </linearGradient>
      </defs>
      {HEBRAS.map((h) => <path key={h.d} d={h.d} stroke={h.color} strokeWidth={h.ancho} strokeLinecap="round" />)}
      <path d={MASA} fill={`url(#${id}-masa)`} />
      {VETAS.map((v) => <path key={v.d} d={v.d} stroke="#bfeef2" strokeWidth="0.8" opacity={v.tono} />)}
    </svg>
  );
}

/** Arco abierto con un destello de cuatro puntas. */
function Arco({ acento }: { acento: string }) {
  return (
    <svg {...LIENZO}>
      <path d="M28 -10C22 74 68 134 150 134M228 -10C234 42 224 76 198 106" stroke={acento} strokeWidth="20" />
      <path d="M160 84C164 122 168 130 254 134C168 138 164 146 160 184C156 146 152 138 110 134C152 130 156 122 160 84Z" fill={acento} />
    </svg>
  );
}

/** Linea fina que sube y baja en angulo. */
function Angulo({ acento }: { acento: string }) {
  return (
    <svg {...LIENZO}>
      <path d="M0 98H142L160 62L200 146H186L160 90L134 146H120L142 98M178 98H320" stroke={acento} strokeWidth="1.6" strokeLinejoin="round" />
    </svg>
  );
}

function Cuadro({ acento }: { acento: string }) {
  return (
    <svg {...LIENZO}>
      <path fillRule="evenodd" d="M110 46H208Q214 46 214 52V150Q214 156 208 156H110Q104 156 104 150V52Q104 46 110 46ZM134 78V136L184 124V66Z" fill={acento} />
    </svg>
  );
}

function Curva({ acento }: { acento: string }) {
  return (
    <svg {...LIENZO}>
      <path d="M0 78C52 72 74 40 70 -6H100C104 46 74 78 34 92C78 108 108 146 122 208H86C74 154 46 116 0 104Z" fill={acento} />
    </svg>
  );
}

/** Panel curvo a la derecha y puntos a la izquierda. */
function Franja({ acento }: { acento: string }) {
  return (
    <svg {...LIENZO}>
      <path d="M40 202C76 178 100 160 122 130C140 162 150 182 154 202Z" fill="#000" opacity="0.14" />
      {PUNTOS.filter((p) => p.x < 250).map((p) => <ellipse key={`${p.x}-${p.y}`} cx={p.x} cy={p.y} rx="2.3" ry="1.8" fill="#fff" opacity={p.tono} />)}
      <path d="M272 0C312 34 308 78 268 118C236 152 200 180 152 202H320V0Z" fill={acento} />
    </svg>
  );
}

function Letra({ acento }: { acento: string }) {
  return (
    <svg {...LIENZO}>
      <text x="4" y="188" fontFamily="Georgia, 'Times New Roman', serif" fontSize="232" fill={acento} opacity="0.6">R</text>
    </svg>
  );
}

function Confeti() {
  return (
    <svg {...LIENZO}>
      {Array.from({ length: 26 }, (_, i) => {
        const [x, y, g] = [6 + azar(i) * 74 * (1 - i / 60), 6 + i * 7.4, azar(i + 50) * 360];
        return <path key={i} d="M0 -6L6 5H-6Z" transform={`translate(${f(x)} ${f(y)}) rotate(${f(g)})`} fill={["#f8d21c", "#ffffff", "#7ccf5a", "#ef7d22"][i % 4]} opacity="0.85" />;
      })}
    </svg>
  );
}

function Punto({ acento }: { acento: string }) {
  return <svg {...LIENZO}><circle cx="160" cy="96" r="20" fill={acento} /></svg>;
}

export function DibujoTarjeta({ diseno: { dibujo, acento = "#ffffff55" }, id }: { diseno: Diseno; id: string }) {
  switch (dibujo) {
    case "ondas": return <Ondas id={id} acento={acento} />;
    case "plumas": return <Plumas id={id} />;
    case "arco": return <Arco acento={acento} />;
    case "angulo": return <Angulo acento={acento} />;
    case "cuadro": return <Cuadro acento={acento} />;
    case "curva": return <Curva acento={acento} />;
    case "franja": return <Franja acento={acento} />;
    case "letra": return <Letra acento={acento} />;
    case "confeti": return <Confeti />;
    case "punto": return <Punto acento={acento} />;
    default: return null;
  }
}
