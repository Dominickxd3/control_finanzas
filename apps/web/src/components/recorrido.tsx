/* ============================================================================
   RECORRIDO INTERACTIVO
   ----------------------------------------------------------------------------
   Entra a cada seccion con datos ficticios, ilumina una parte y la explica. En
   algunas la persona toca y prueba de verdad; en el resto la pantalla no responde.
   Al terminar o saltarlo se borra todo lo ficticio y queda su propia cuenta.
   En el celular la explicacion va abajo; en la computadora, al lado.
============================================================================ */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { QueryClientProvider, type QueryClient } from "@tanstack/react-query";
import { ArrowLeft, ArrowRight, CircleCheck, Hand, X } from "lucide-react";
import { createPortal } from "react-dom";
import { useLocation, useNavigate } from "react-router";

import { Simbolo } from "@/components/logo";
import { NAV_GRUPOS, PERFIL } from "@/components/layout/nav-items";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/lib/auth";
import { clienteEjemplo, CREDITO } from "@/lib/ejemplo";
import { useEjemplo } from "@/lib/ejemplo-activo";
import { usePermisos } from "@/lib/permisos";
import { useUI } from "@/lib/ui-store";

type Paso = { ruta: string; seccion: string; en?: string; titulo: string; texto: string; /** Que puede tocar ahi mismo */ prueba?: string; /** Este paso lleva a otra seccion */ ir?: string };
const seccion = (ruta: string, nombre: string, entrada: string | null, pasos: Omit<Paso, "ruta" | "seccion">[]): Paso[] => {
  const url = ruta.split("?")[0];
  // En el celular, lo que no esta en la barra se abre desde «Mas»; el perfil, desde el usuario
  const menu = `nav a[href="${url}"], ${url === PERFIL.href ? '[data-slot="sidebar"] button[aria-label^="Menú de"], ' : ""}nav button[aria-label^="Más opciones"]`;
  return [...(entrada ? [{ ruta: "", seccion: nombre, en: menu, titulo: nombre, texto: entrada, ir: nombre }] : []), ...pasos.map((p) => ({ ...p, ruta, seccion: nombre }))];
};

const PASOS: Paso[] = [
  ...seccion("/", "Inicio", null, [
    { en: 'section[aria-labelledby="inicio-queda"]', titulo: "Su dinero de un vistazo", texto: "Usted dice cuánto quiere gastar al mes y aquí ve cuánto le queda." },
    { en: 'section[aria-labelledby="inicio-tengo"]', titulo: "Lo que tiene", texto: "El saldo de su cuenta, leído de su estado de cuenta, más lo que registró después." },
    { en: 'section[aria-labelledby="proximos-pagos"]', titulo: "Cuándo pagar", texto: "Qué tarjeta vence, qué día y cuánto debe separar. Le avisamos antes de la fecha." },
    { en: '[aria-label="Periodo"]', titulo: "Elija qué tiempo ver", texto: "Más abajo está su resumen del año, del mes o de la semana.", prueba: "Toque «Año» o «Semana» y vea cómo cambian los montos." },
    { en: '[data-guia="registrar"]', titulo: "Anote un gasto o un ingreso", texto: "Este botón es el que más usará: monto, en qué fue y con qué pagó." },
  ]),
  ...seccion(`/tarjetas?tarjeta=${CREDITO}`, "Wallet", "Aquí están sus tarjetas y billeteras.", [
    { en: '[data-guia="pila"]', titulo: "Sus tarjetas y billeteras", texto: "Crédito, débito y billeteras como Yape. Solo se guardan los 4 últimos dígitos.", prueba: "Toque otra tarjeta para pasarla al frente." },
    { en: '[aria-label="Por pagar"], [aria-label="Saldo de la billetera"], [aria-label="Movimientos de la tarjeta"]', titulo: "El detalle de cada una", texto: "En una de crédito ve cuánto pagar y hasta qué día. Cuando pague, toque «Ya pagué» y deja de avisarle." },
    { en: '[data-guia="importar"]', titulo: "Suba su estado de cuenta", texto: "Con el PDF o el Excel de su banco se registran todos sus gastos, sin escribirlos uno por uno ni repetirlos." },
  ]),
  ...seccion("/transacciones", "Transacciones", "Todo lo que entra y sale, en un solo lugar.", [
    { en: 'section[aria-labelledby="gasto-tarjeta"]', titulo: "Con qué pagó", texto: "Cuánto gastó con cada tarjeta o billetera este mes." },
    { en: '[aria-label="Tipo"]', titulo: "Filtre lo que busca", texto: "Vea todo, solo lo que recibió o solo lo que gastó.", prueba: "Toque «Ingresos» o «Gastos»." },
    { en: '[data-guia="lista"]', titulo: "Sus movimientos", texto: "Cada uno con su fecha, categoría y monto. Puede corregirlo o eliminarlo cuando quiera." },
  ]),
  ...seccion("/ahorros", "Metas de Ahorro", "Para lo que quiere lograr: un viaje, una laptop, un fondo.", [
    { en: 'section[aria-label="Total ahorrado"]', titulo: "Lo que ya guardó", texto: "La suma de todas sus metas y cuánto le falta." },
    { en: '[data-guia="meta"]', titulo: "Una meta", texto: "Le decimos cuánto apartar al mes para llegar a tiempo. Cada vez que guarde, regístrelo aquí." },
  ]),
  ...seccion("/boletas", "Mis Boletas", "Sus boletas de pago, mes a mes.", [
    { en: 'section[aria-labelledby="boletas-anio"]', titulo: "Lo que recibió en el año", texto: "Sueldo, gratificación y CTS, con lo que le descuentan." },
    { en: '[data-guia="boletas"]', titulo: "Cada boleta", texto: "Suba el PDF y se llena sola. Su sueldo queda registrado como ingreso." },
  ]),
  ...seccion("/reportes", "Reportes", "Para saber en qué se va su dinero.", [
    { en: '[aria-label="Gastos del periodo"]', titulo: "Cuánto gastó y qué días", texto: "Y si gastó más o menos que el mes anterior." },
    { en: '[data-guia="categorias"]', titulo: "En qué gastó", texto: "Comida, transporte, servicios y más.", prueba: "Toque una categoría para ver solo esa." },
    { en: '[data-guia="exportar"]', titulo: "Descárguelo", texto: "Su reporte en Excel o PDF, para guardarlo o imprimirlo." },
  ]),
  ...seccion("/perfil?ver=conexiones", "Mi perfil", "Su cuenta, su seguridad y sus conexiones.", [
    { en: '[aria-labelledby="telegram"], [aria-labelledby="buzon"]', titulo: "Que se anote solo", texto: "Conecte Telegram y dígale «gasté 15 en almuerzo», o conecte los avisos de su banco por correo." },
    { en: 'button[aria-label^="Notificaciones"]', titulo: "Sus avisos", texto: "La campana le recuerda los pagos por vencer y si pasa su límite." },
  ]),
];

const visible = (selector: string) => {
  for (const s of selector.split(", ")) {
    const e = [...document.querySelectorAll<HTMLElement>(s)].find((x) => x.getClientRects().length > 0 && x.getBoundingClientRect().width > 0);
    if (e) return e;
  }
};
type Caja = { x: number; y: number; w: number; h: number };
const MARGEN = 12;
const ESPERA = 4000;

/** Lo de dentro ve los datos ficticios mientras dure el recorrido; despues, otra vez los suyos. */
export function ConEjemplo({ children }: { children: ReactNode }) {
  const activo = useEjemplo((s) => s.activo);
  return activo ? <Ejemplo>{children}</Ejemplo> : <>{children}</>;
}

function Ejemplo({ children }: { children: ReactNode }) {
  const [cliente] = useState<QueryClient>(clienteEjemplo); // desaparece con este componente
  // Lo que toque al probar no cambia sus preferencias
  useEffect(() => () => { useUI.setState(useEjemplo.getState().antes); }, []);
  return (
    <QueryClientProvider client={cliente}>
      {children}
      <Guia />
    </QueryClientProvider>
  );
}

function Guia() {
  const user = useAuth((s) => s.user);
  const marcar = useUI((s) => s.vioRecorrido);
  const { puede } = usePermisos();
  const navigate = useNavigate();
  const { pathname, search } = useLocation();
  const inicio = useRef(pathname + search);
  const primeraVez = useRef(!useUI.getState().recorridoVisto[user?.id ?? 0]);
  // Solo las secciones que esta persona puede abrir. -1 es la bienvenida; al final, la despedida
  const permitidas = NAV_GRUPOS.flatMap((g) => g.items).filter((i) => puede(i.href)).map((i) => i.label).join();
  const pasos = useMemo(() => PASOS.filter((p) => p.seccion === PERFIL.label || permitidas.split(",").includes(p.seccion)), [permitidas]);
  const [n, setN] = useState(-1);
  const sentido = useRef(1);
  const paso = pasos[n] as Paso | undefined;
  const ruta = paso?.ruta || (n < 0 || n >= pasos.length ? "/" : undefined);
  const [lista, setLista] = useState(-2); // el paso cuya parte ya esta en pantalla
  const [caja, setCaja] = useState<Caja | null>(null);
  const [hecho, setHecho] = useState(false);
  const [tam, setTam] = useState({ w: 0, h: 0 });
  const tarjeta = useRef<HTMLDivElement>(null);
  const central = !paso;
  const mostrar = central || lista === n;

  const terminar = useCallback(() => {
    if (user) marcar(user.id);
    void navigate(primeraVez.current ? "/" : inicio.current, { replace: true });
    useEjemplo.setState({ activo: false });
    window.scrollTo(0, 0);
  }, [marcar, navigate, user]);
  const mover = useCallback((d: number) => {
    sentido.current = d;
    setHecho(false);
    setN((x) => Math.max(-1, Math.min(pasos.length, x + d)));
  }, [pasos.length]);
  const siguiente = () => mover(1);
  const saltarSeccion = () => { const i = pasos.findIndex((p, k) => k > n && p.seccion !== paso?.seccion); mover((i < 0 ? pasos.length : i) - n); };

  // 1. Abrir la pantalla del paso
  useEffect(() => {
    if (ruta && ruta !== pathname + search) { void navigate(ruta, { replace: true }); window.scrollTo(0, 0); }
  }, [ruta, pathname, search, navigate]);

  // 2. Esperar su parte, acercarla y seguirla mientras la pagina se mueve
  useEffect(() => {
    if (!paso?.en) { setCaja(null); return; }
    const [desde, en] = [performance.now(), paso.en];
    const quieto = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let [cuadro, acercado, actual] = [0, false, null as Caja | null];
    const seguir = () => {
      cuadro = requestAnimationFrame(seguir);
      const enRuta = !ruta || ruta === location.pathname + location.search;
      const e = enRuta ? visible(en) : undefined;
      if (!e) {
        // No sale en la pantalla de esta persona: se pasa de largo, en el mismo sentido
        if (!acercado && performance.now() - desde > ESPERA) { cancelAnimationFrame(cuadro); mover(sentido.current < 0 ? -1 : 1); }
        return;
      }
      if (!acercado) {
        acercado = true;
        const alto = e.getBoundingClientRect().height;
        const cabe = alto < window.innerHeight - 340;
        const centrar = window.innerWidth >= 768 && cabe;
        const antes = e.style.scrollMarginTop;
        e.style.scrollMarginTop = window.innerWidth >= 768 ? "24px" : "calc(4.5rem + env(safe-area-inset-top))";
        e.scrollIntoView({ block: centrar ? "center" : "start", behavior: "instant" });
        e.style.scrollMarginTop = antes;
        setLista(n);
      }
      const r = e.getBoundingClientRect();
      const meta = { x: r.x - 6, y: r.y - 6, w: r.width + 12, h: r.height + 12 };
      const a = actual;
      const cerca = !a || quieto || (["x", "y", "w", "h"] as const).every((k) => Math.abs(a[k] - meta[k]) < 1);
      const nueva = cerca ? meta : { x: a!.x + (meta.x - a!.x) * 0.3, y: a!.y + (meta.y - a!.y) * 0.3, w: a!.w + (meta.w - a!.w) * 0.3, h: a!.h + (meta.h - a!.h) * 0.3 };
      if (!a || (["x", "y", "w", "h"] as const).some((k) => a[k] !== nueva[k])) { actual = nueva; setCaja(nueva); }
    };
    cuadro = requestAnimationFrame(seguir);
    const tocar = (ev: MouseEvent) => { if (paso.prueba && visible(en)?.contains(ev.target as Node) && (ev.target as Element).closest("button, a")) setHecho(true); };
    document.addEventListener("click", tocar, true);
    return () => { cancelAnimationFrame(cuadro); document.removeEventListener("click", tocar, true); };
  }, [paso, n, ruta, mover]);

  // 3. El foco va a la explicacion: el lector de pantalla la lee y el teclado la maneja
  useEffect(() => { if (mostrar) tarjeta.current?.focus({ preventScroll: true }); }, [mostrar, n]);
  useLayoutEffect(() => {
    const t = tarjeta.current;
    if (!t) return;
    const medir = () => setTam({ w: t.offsetWidth, h: t.offsetHeight });
    medir();
    const o = new ResizeObserver(medir);
    o.observe(t);
    return () => o.disconnect();
  }, [mostrar, n]);
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (e.key === "Escape") { e.stopPropagation(); terminar(); }
      else if (e.key === "ArrowRight" && mostrar && n < pasos.length) mover(1);
      else if (e.key === "ArrowLeft" && mostrar && n > -1) mover(-1);
      else if (e.key === "Tab" && !paso?.prueba) {
        // Lo de atras no responde: el foco no debe irse alli
        const botones = [...(tarjeta.current?.querySelectorAll<HTMLElement>("button") ?? [])];
        if (!botones.length) return;
        const i = botones.indexOf(document.activeElement as HTMLElement);
        e.preventDefault();
        botones[(i + (e.shiftKey ? -1 : 1) + botones.length) % botones.length].focus();
      }
    };
    document.addEventListener("keydown", tecla, true);
    return () => document.removeEventListener("keydown", tecla, true);
  }, [terminar, mover, mostrar, n, pasos.length, paso?.prueba]);

  const [W, H] = [window.innerWidth, window.innerHeight];
  const hueco = !central && mostrar ? caja : null;
  const dela = pasos.filter((p) => p.seccion === paso?.seccion && !p.ir);
  const nombre = user?.nombre.trim().split(" ")[0] ?? "";

  return createPortal(
    <div className="fixed inset-0 z-[70]" style={{ pointerEvents: "none" }}>
      {/* El velo no deja tocar lo de atras; el hueco si, cuando el paso es para probar */}
      <div aria-hidden="true" className="absolute inset-0 bg-black/60" style={{ pointerEvents: "auto", clipPath: hueco ? recorte(hueco, W, H) : undefined }} />
      {hueco && (
        <div aria-hidden="true" onClick={paso?.ir ? siguiente : undefined}
          className={`absolute rounded-xl ring-2 ring-white ${paso?.ir || (paso?.prueba && !hecho) ? "guia-pulso" : ""} ${paso?.ir ? "cursor-pointer" : ""}`}
          style={{ left: hueco.x, top: hueco.y, width: hueco.w, height: hueco.h, pointerEvents: paso?.prueba ? "none" : "auto" }} />
      )}
      {mostrar && (
        <div ref={tarjeta} key={n} role="dialog" aria-modal={!paso?.prueba} aria-labelledby="guia-titulo" aria-describedby="guia-texto" tabIndex={-1}
          className={`entra absolute flex max-h-[calc(100dvh-1.5rem)] flex-col gap-3 overflow-y-auto rounded-2xl border border-border bg-card p-5 text-foreground shadow-2xl outline-none ${central ? "w-[min(26rem,calc(100vw-1.5rem))]" : "max-md:inset-x-3 md:w-90"}`}
          style={{ pointerEvents: "auto", ...(central ? { left: "50%", top: "50%", translate: "-50% -50%" } : sitio(hueco, tam, W, H)) }}>
          {central ? (
            <>
              <Simbolo className="size-12" />
              <h2 id="guia-titulo" className="text-xl font-semibold text-balance">{n < 0 ? `¡Hola${nombre && `, ${nombre}`}! Conozca su app` : "¡Listo! Ahora, con sus datos"}</h2>
              <p id="guia-texto" className="text-[15px] leading-relaxed text-muted-foreground">
                {n < 0 ? "Entraremos a cada sección con datos de ejemplo, para que vea cómo funciona. Puede tocar y probar: nada de esto se guarda." : primeraVez.current ? "Los datos de ejemplo se borran ahora y su cuenta queda limpia. Empiece por su plan del mes y su primera tarjeta." : "Los datos de ejemplo se borran ahora y vuelven los suyos, tal como estaban."}
              </p>
              <div className="mt-1 flex flex-col gap-2">
                <Button className="h-12 text-base" onClick={n < 0 ? siguiente : terminar}>{n < 0 ? <>Empezar <ArrowRight /></> : primeraVez.current ? "Empezar con mis datos" : "Volver a mis datos"}</Button>
                <Button variant="ghost" className="h-11" onClick={n < 0 ? terminar : () => mover(-1)}>{n < 0 ? "Saltar recorrido" : "Atrás"}</Button>
              </div>
            </>
          ) : (
            <>
              <div className="flex items-center gap-2">
                <span className="min-w-0 truncate text-xs font-semibold">{paso!.seccion}{!paso!.ir && ` · ${dela.indexOf(paso!) + 1} de ${dela.length}`}</span>
                <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">Datos de ejemplo</span>
                <button type="button" aria-label="Saltar recorrido" onClick={terminar} className="-my-2.5 -mr-3 ml-auto flex size-11 shrink-0 items-center justify-center rounded-full text-muted-foreground outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"><X className="size-5" aria-hidden="true" /></button>
              </div>
              <div role="progressbar" aria-label="Avance del recorrido" aria-valuemin={0} aria-valuemax={pasos.length} aria-valuenow={n + 1} className="h-1 shrink-0 overflow-hidden rounded-full bg-muted">
                <div className="h-full rounded-full bg-foreground" style={{ width: `${((n + 1) / pasos.length) * 100}%` }} />
              </div>
              <div className="flex flex-col gap-1">
                <h2 id="guia-titulo" className="text-base font-semibold text-balance">{paso!.titulo}</h2>
                <p id="guia-texto" className="text-sm leading-relaxed text-muted-foreground">{paso!.texto}</p>
              </div>
              {paso!.prueba && (
                <p role="status" className={`flex items-start gap-2 rounded-xl px-3 py-2.5 text-sm font-medium ${hecho ? "bg-positivo/12 text-positivo" : "bg-muted"}`}>
                  {hecho ? <><CircleCheck className="mt-0.5 size-4 shrink-0" aria-hidden="true" /> ¡Muy bien! Así de fácil.</> : <><Hand className="mt-0.5 size-4 shrink-0" aria-hidden="true" /> {paso!.prueba}</>}
                </p>
              )}
              <div className="flex items-center gap-2 max-[359px]:gap-1">
                <Button variant="outline" size="icon" className="size-11 shrink-0" aria-label="Atrás" onClick={() => mover(-1)}><ArrowLeft /></Button>
                {!paso!.ir && dela.indexOf(paso!) < dela.length - 1 && <Button variant="ghost" className="h-11 px-3 text-muted-foreground max-[359px]:px-1 max-[359px]:text-[13px]" onClick={saltarSeccion}>Saltar sección</Button>}
                <Button className="ml-auto h-11 min-w-0 px-5 max-[359px]:px-3" onClick={siguiente}><span className="truncate">{paso!.ir ? `Ir a ${paso!.ir}` : "Siguiente"}</span> <ArrowRight /></Button>
              </div>
            </>
          )}
        </div>
      )}
    </div>,
    document.body,
  );
}

/** Todo el velo menos un rectangulo de esquinas redondas */
function recorte({ x, y, w, h }: Caja, W: number, H: number) {
  const r = Math.min(12, w / 2, h / 2);
  return `path(evenodd, "M0 0H${W}V${H}H0Z M${x + r} ${y}H${x + w - r}A${r} ${r} 0 0 1 ${x + w} ${y + r}V${y + h - r}A${r} ${r} 0 0 1 ${x + w - r} ${y + h}H${x + r}A${r} ${r} 0 0 1 ${x} ${y + h - r}V${y + r}A${r} ${r} 0 0 1 ${x + r} ${y}Z")`;
}

/** Donde cabe la explicacion sin tapar lo que explica. Si es mas alto que la pantalla, abajo. */
function sitio(c: Caja | null, { w, h }: { w: number; h: number }, W: number, H: number): CSSProperties {
  const abajo = { bottom: `calc(${MARGEN}px + env(safe-area-inset-bottom))` };
  if (!c) return { ...abajo, right: MARGEN };
  const entre = (v: number, max: number) => Math.max(MARGEN, Math.min(v, max - MARGEN));
  if (H < 500 && W >= 560) return { ...(c.x + c.w / 2 > W / 2 ? { left: MARGEN, right: "auto" } : { left: "auto", right: MARGEN }), top: MARGEN, width: 348 }; // celular echado: a un lado
  if (W < 768) return c.y + c.h <= H - h - 2 * MARGEN ? abajo : c.y >= h + 2 * MARGEN ? { bottom: H - c.y + MARGEN } : abajo;
  const arriba = entre(c.y, H - h);
  if (c.x + c.w + w + 2 * MARGEN <= W) return { left: c.x + c.w + MARGEN, top: arriba };
  if (c.y + c.h + h + 2 * MARGEN <= H) return { left: entre(c.x, W - w), top: c.y + c.h + MARGEN };
  if (c.y - h >= 2 * MARGEN) return { left: entre(c.x, W - w), top: c.y - h - MARGEN };
  if (c.x - w >= 2 * MARGEN) return { left: c.x - w - MARGEN, top: arriba };
  return { right: MARGEN * 2, bottom: MARGEN * 2 };
}
