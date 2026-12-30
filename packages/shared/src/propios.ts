/* Dinero que la persona se envia a si misma: si llega a otra cuenta que lleva en la app, cambia de lugar y no es un gasto. */
const palabras = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toUpperCase().replace(/[^A-Z ]+/g, " ").split(" ").filter(Boolean);

/** El texto es solo su nombre, con o sin "PLIN -" delante. Pide el primer nombre y un apellido completos, para no confundir a un familiar. */
export function aSuNombre(descripcion: string | null | undefined, titular: string | null | undefined): boolean {
  const suyo = palabras(titular ?? "");
  const texto = (descripcion ?? "").toUpperCase();
  const [, banco, resto] = /^\s*((?:PLIN|YAPE|BIM)-)?(?:[A-Z ]{2,12} - ?)?(.*)$/.exec(texto) ?? [];
  // "DOMINGA PER*": Yape esconde el apellido, asi que puede ser otra persona
  if (!resto || resto.includes("*")) return false;
  const otra = palabras(resto);
  const ultimo = otra.at(-1) ?? "";
  // El estado del banco recorta el nombre: "PLIN-ANA PERE"
  const esta = (p: string) => suyo.includes(p) || (!!banco && p === ultimo && p.length >= 3 && suyo.some((x) => x.startsWith(p)));
  return otra.length >= 2 && new Set(otra).size === otra.length && otra[0] === suyo[0] && otra.every(esta);
}

type Movimiento = { Monto: number; Descripcion?: string | null; TarjetaId?: number | null; categoria?: { Tipo: string } | null };
type Medio = { Id: number; Tipo: string; Banco?: string | null; VinculadaId?: number | null };

/** Bancos que reciben por Plin */
const CON_PLIN = ["PLIN", "INTERBANK", "BBVA", "SCOTIABANK", "BANBIF"];

/** El envio llega a otra cuenta o billetera que la persona tiene en la app. Si no, la app le pierde el rastro y es un gasto. */
export function llegaACuentaSuya(descripcion: string | null | undefined, origen: number | null | undefined, medios: Medio[]): boolean {
  // "PLIN - ANA PEREZ", "PLIN-ANA PERE"; sin nada delante, a otro Yape
  const destino = palabras(/^\s*([^-]{2,12}?) ?- ?\S/.exec(descripcion ?? "")?.[1] ?? "YAPE");
  const bancos = destino.includes("PLIN") ? CON_PLIN : destino;
  return medios.some((t) => t.Id !== origen && t.Tipo !== "C" && palabras(t.Banco ?? "").some((p) => bancos.includes(p)));
}

/** Aparta los envios a otra cuenta suya que esta en la app. Lo enviado con una tarjeta de credito se queda: esa plata si se debe. */
export function separarPropios<M extends Movimiento>(movimientos: M[], titular: string | null | undefined, medios: Medio[]): { resto: M[]; propios: M[] } {
  const deCredito = (id?: number | null) => {
    const t = medios.find((x) => x.Id === id);
    return t?.Tipo === "C" || medios.find((x) => x.Id === t?.VinculadaId)?.Tipo === "C";
  };
  const propios = movimientos.filter((m) => m.categoria?.Tipo === "G" && m.Monto > 0 && aSuNombre(m.Descripcion, titular) && !deCredito(m.TarjetaId) && llegaACuentaSuya(m.Descripcion, m.TarjetaId, medios));
  const aparte = new Set(propios);
  return { propios, resto: propios.length ? movimientos.filter((m) => !aparte.has(m)) : movimientos };
}
