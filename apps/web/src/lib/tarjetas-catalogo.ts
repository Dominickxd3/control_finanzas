/* Bancos y tarjetas que se pueden escoger. Con "fondo": vista en la pagina oficial del banco (dic. 2026);
   sin "fondo": solo el nombre, y se pinta con el color del nivel o del banco. */
export type Dibujo = "ondas" | "plumas" | "arco" | "angulo" | "cuadro" | "curva" | "franja" | "letra" | "confeti" | "punto" | "liso";
export type Diseno = {
  fondo: [string, string];
  dibujo: Dibujo;
  /** Color del dibujo */
  acento?: string;
  /** Texto oscuro en toda la tarjeta, o solo a la izquierda */
  tinta?: "oscura" | "izquierda";
};
export type Marca = "VISA" | "MASTERCARD" | "AMEX";
/** tipo: "D" debito; sin tipo, credito */
export type Producto = { nombre: string; tipo?: "D"; marca?: Marca; claves?: string[]; diseno?: Diseno };
export type Banco = { nombre: string; patron: RegExp; productos: Producto[] };

const d = (a: string, b: string, dibujo: Dibujo = "liso", mas: Partial<Diseno> = {}): Diseno => ({ fondo: [a, b], dibujo, ...mas });
const visa = (nombre: string, diseno?: Diseno, claves?: string[]): Producto => ({ nombre, marca: "VISA", diseno, claves });
const debito = (nombre: string, marca?: Marca, diseno?: Diseno, claves?: string[]): Producto => ({ nombre, tipo: "D", marca, diseno, claves });
/** Mastercard Debito de Scotiabank: se escoge el color */
const COLORES: [string, string, string, boolean?][] = [
  ["NARANJA", "#d9591c", "#c44c12"], ["ROSADA", "#c93a92", "#b32c80"], ["AMARILLA", "#fbd915", "#f0c800", true],
  ["VERDE", "#0b8457", "#066f48"], ["MORADA", "#7c4fa3", "#693f8e"], ["CELESTE", "#0a86b8", "#0674a2"],
];

export const CATALOGO: Banco[] = [
  {
    nombre: "BCP", patron: /\b(bcp|banco de credito|io)\b/,
    productos: [
      visa("LIGHT", d("#ffffff", "#eef0f3", "plumas", { tinta: "izquierda" })),
      visa("IO", d("#404042", "#000000")),
      visa("LATAM PASS CLASICA", d("#1d3a7c", "#2f66ae", "ondas", { acento: "#8fb2e0" }), ["latam"]),
      visa("LATAM PASS ORO", d("#836c3b", "#bda75c", "ondas", { acento: "#c6b062" }), ["latam", "oro"]),
      visa("LATAM PASS PLATINUM", d("#6c6e73", "#9b9da1", "ondas", { acento: "#d5d6d9" }), ["latam", "platinum"]),
      visa("LATAM PASS SIGNATURE", d("#26221f", "#3d3833", "ondas", { acento: "#8d857c" }), ["latam", "signature"]),
      visa("QORE", d("#0c74b4", "#123a86", "arco", { acento: "#2f9ada" })),
      visa("QORE ORO", d("#a87a1f", "#b98a2c", "arco", { acento: "#dcb566" })),
      visa("QORE PLATINUM", d("#7b7d80", "#6a6c6f", "arco", { acento: "#a9abad" })),
      visa("QORE SIGNATURE", d("#0a0a0a", "#000000", "arco", { acento: "#3a3a38" })),
      visa("QORE INFINITE"),
      visa("CLASICA", d("#1c3c7e", "#2a6cb3", "ondas", { acento: "#7fb0e4" })),
      debito("CREDIMAS", "VISA", d("#0a6fb8", "#0c62a6", "franja", { acento: "#f07a1e" }), ["credimas"]),
      debito("CLASICA", "VISA", d("#0a6fb8", "#0c62a6", "franja", { acento: "#f07a1e" })),
      debito("LATAM PASS", "VISA", d("#0a6fb8", "#0c62a6", "franja", { acento: "#a9abb1" }), ["latam"]),
      debito("ORO", "VISA", d("#a98a30", "#b3933a", "franja", { acento: "#86702f" })),
      debito("CON DISEÑO", "VISA", d("#151d27", "#0d131b"), ["diseno"]),
    ],
  },
  {
    nombre: "Interbank", patron: /\binterbank\b/,
    productos: [
      visa("ACCESS", d("#078a3e", "#06a048", "cuadro", { acento: "#056b30" })),
      visa("PREMIA", d("#ffffff", "#f4f5f7", "cuadro", { acento: "#0a35a8", tinta: "oscura" })),
      visa("CLASICA", d("#0033ab", "#002c96")),
      visa("ORO", d("#a87a00", "#bb8900")),
      visa("PLATINUM", d("#7d8181", "#6e7272")),
      visa("SIGNATURE", d("#0a121d", "#05090f")),
      visa("INFINITE", d("#4c4e51", "#77797c")),
      { nombre: "AMEX BENEFIT", marca: "AMEX", diseno: d("#5d87ad", "#416f98") },
      { nombre: "AMEX GREEN", marca: "AMEX", diseno: d("#a6dcbf", "#86c8a4", "liso", { tinta: "oscura" }) },
      { nombre: "AMEX GOLD", marca: "AMEX", diseno: d("#d3ab58", "#b98d35", "liso", { tinta: "oscura" }), claves: ["amex", "oro"] },
      { nombre: "AMEX PLATINUM", marca: "AMEX", diseno: d("#86888a", "#6d6f71") },
      { nombre: "AMEX BLACK", marca: "AMEX", diseno: d("#0a121d", "#05090f") },
      debito("BENEFIT", "VISA", d("#078a3e", "#06a048", "cuadro", { acento: "#0a35a8" })),
      debito("CLASICA", "VISA", d("#ffffff", "#f3f5f4", "liso", { tinta: "oscura" })),
      debito("ORO", "VISA", d("#8a6a0a", "#ad8714")),
    ],
  },
  {
    nombre: "BBVA", patron: /\b(bbva|continental)\b/,
    productos: [
      visa("CERO", d("#a6d8f3", "#79c2ea", "angulo", { acento: "#2f9fd0", tinta: "oscura" })),
      visa("BASICA", d("#ffffff", "#f6f8fa", "angulo", { acento: "#3b9ccb", tinta: "oscura" })),
      { nombre: "BFREE", diseno: d("#f1f2f3", "#e2e4e6", "angulo", { acento: "#86bfd6", tinta: "oscura" }) },
      { nombre: "PLATINUM", diseno: d("#85868c", "#55565d", "angulo", { acento: "#c9cacf" }) },
      visa("SIGNATURE", d("#4a4a4a", "#101010", "angulo", { acento: "#8a8a8a" })),
      { nombre: "BLACK", marca: "MASTERCARD", diseno: d("#4a4a4a", "#101010", "angulo", { acento: "#8a8a8a" }) },
      visa("INFINITE", d("#25282a", "#0b0c0d", "angulo", { acento: "#a8a8a8" })),
      debito("DEBITO", undefined, d("#16868e", "#107179", "angulo", { acento: "#7fe0ea" })),
    ],
  },
  {
    nombre: "Scotiabank", patron: /\bscotia/,
    productos: [
      visa("SIN MEMBRESIA", d("#e3202b", "#b90d17")),
      visa("CLASICA", d("#e3202b", "#b90d17")),
      ...["SMART", "ORO", "PLATINUM", "SIGNATURE", "INFINITE", "AADVANTAGE PLATINUM", "AADVANTAGE SIGNATURE"].map((n) => visa(n)),
      { nombre: "BLACK", marca: "MASTERCARD" },
      debito("DEBITO", "MASTERCARD", d("#e3202b", "#cf1822")),
      ...COLORES.map(([n, a, b, oscura]) => debito(`DEBITO ${n}`, "MASTERCARD", d(a, b, "liso", oscura ? { tinta: "oscura" } : {}))),
      debito("GOLD", "MASTERCARD", d("#8a6f49", "#7d633f")),
      debito("PREMIUM", "MASTERCARD", d("#20201e", "#141413")),
      debito("VISA DEBITO", "VISA", d("#e3202b", "#cf1822")),
      debito("VISA PLATINUM", "VISA", d("#53524b", "#454440")),
    ],
  },
  {
    nombre: "Banco Ripley", patron: /\bripley\b/,
    productos: [
      { nombre: "PREMIUM", marca: "MASTERCARD", diseno: d("#26272b", "#101113", "curva", { acento: "#f0b81c" }) },
      { nombre: "SILVER", marca: "MASTERCARD", diseno: d("#5b5b5b", "#4a4a4a", "curva", { acento: "#8f8f8f" }) },
      { nombre: "BASIC", marca: "MASTERCARD", diseno: d("#5b5b5b", "#4a4a4a", "curva", { acento: "#8f8f8f" }) },
      debito("DEBITO", "MASTERCARD", d("#4b0d63", "#7a4390", "letra", { acento: "#a286b5" })),
    ],
  },
  { nombre: "Banco Falabella", patron: /\bfalabella\b/, productos: [visa("CMR CLASICA"), visa("CMR PLATINUM"), debito("DEBITO", "VISA", d("#6a6c70", "#56585c"))] },
  { nombre: "BanBif", patron: /\bbanbif\b/, productos: ["CERO MEMBRESIA", "CLASICA", "ORO", "PLATINUM", "SIGNATURE", "INFINITE"].map((n) => visa(n)).concat(debito("DEBITO")) },
  { nombre: "Diners Club", patron: /\bdiners\b/, productos: [{ nombre: "CLUB MILES" }] },
  { nombre: "Banco Pichincha", patron: /\bpichincha\b/, productos: [debito("DEBITO")] },
  { nombre: "Banco de la Nación", patron: /\bnacion\b/, productos: [debito("MULTIRED")] },
  { nombre: "Mibanco", patron: /\bmibanco\b/, productos: [debito("DEBITO", "VISA", d("#0a8042", "#066b36", "confeti"))] },
  {
    nombre: "Sip", patron: /\bsip\b|\boh\b/,
    productos: [
      visa("CREDITO", d("#0c0c0d", "#000000", "punto", { acento: "#00aeff" })),
      debito("DEBITO", "VISA", d("#00aeff", "#18b6ff", "punto", { acento: "#0b0b0c", tinta: "oscura" })),
    ],
  },
];
