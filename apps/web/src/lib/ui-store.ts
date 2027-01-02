/* Preferencias de pantalla (Zustand). */
import type { EstadosTarjeta, LineaEstado, MovimientoInterno } from "@cf/shared";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { almacen } from "@/lib/soporte-activo";
import { useEjemplo } from "@/lib/ejemplo-activo";

export type Periodo = "year" | "month" | "week";
export type Tema = "claro" | "oscuro";

type UI = {
  periodo: Periodo;
  tema: Tema;
  menuAbierto: boolean;
  avisosLeidos: string[];
  avisosSonados: string[];
  sonido: boolean;
  /** Tarjeta que sale ya elegida al registrar un gasto (en este navegador) */
  tarjetaPredeterminada: number | null;
  setPeriodo: (p: Periodo) => void;
  setMenuAbierto: (abierto: boolean) => void;
  marcarAvisos: (claves: string[]) => void;
  sonaronAvisos: (claves: string[]) => void;
  setSonido: (activo: boolean) => void;
  /** Al subir un estado de cuenta, registra lo nuevo sin pasar por la lista */
  importarSolo: boolean;
  /** Lo que la persona indico que ya pago, por tarjeta y vencimiento: "3:2027-01-12" */
  pagosTarjeta: Record<string, number>;
  quitarPagoTarjeta: (clave: string) => void;
  /** La linea utilizada del ultimo estado de cuenta leido, por tarjeta */
  lineaEstado: Record<number, LineaEstado>;
  setLineaEstado: (tarjetaId: number, linea: LineaEstado) => void;
  /** Por cuenta: pagos de tarjeta y movimientos del Wardadito que trae su estado */
  internos: Record<number, MovimientoInterno[]>;
  setInternos: (cuentaId: number, lista: MovimientoInterno[]) => void;
  /** Por tarjeta: lo que habia que pagar en cada cierre y los pagos que recibio */
  estadosTarjeta: Record<number, EstadosTarjeta>;
  setEstadosTarjeta: (tarjetaId: number, estados: EstadosTarjeta) => void;
  /** Por tarjeta: lo suyo ya esta en la base, que desde entonces manda (lib/estados.ts) */
  estadosEnBase: Record<number, boolean>;
  /** Quita lo leido de los estados de esas tarjetas en un mes ("2026-12"), o todo con "" */
  olvidarEstados: (tarjetas: number[], mes: string) => void;
  /** Por usuario: la lista de bienvenida de Inicio */
  primerosPasos: Record<number, "ver" | "oculto">;
  setPrimerosPasos: (usuarioId: number, estado: "ver" | "oculto") => void;
  /** Por usuario: ya termino o salto el recorrido inicial */
  recorridoVisto: Record<number, boolean>;
  vioRecorrido: (usuarioId: number) => void;
  setImportarSolo: (activo: boolean) => void;
  setTarjetaPredeterminada: (id: number | null) => void;
  alternarTema: () => void;
};

const aplicar = (tema: Tema) => {
  document.documentElement.classList.toggle("dark", tema === "oscuro");
  // La barra de estado de la aplicacion instalada sigue el tema (--card de index.css)
  document.querySelector("meta[name=theme-color]")?.setAttribute("content", tema === "oscuro" ? "#191b1f" : "#ffffff");
};

/** Agrega sin repetir y conserva solo los ultimos */
const sumar = (lista: string[], nuevas: string[]) => [...new Set([...lista, ...nuevas])].slice(-300);

export const useUI = create<UI>()(
  persist(
    (set) => ({
      periodo: "month",
      tema: "claro",
      menuAbierto: true,
      avisosLeidos: [],
      avisosSonados: [],
      sonido: true,
      tarjetaPredeterminada: null,
      importarSolo: false,
      pagosTarjeta: {},
      lineaEstado: {},
      internos: {},
      estadosTarjeta: {},
      estadosEnBase: {},
      primerosPasos: {},
      recorridoVisto: {},
      vioRecorrido: (usuarioId) => set((s) => ({ recorridoVisto: { ...s.recorridoVisto, [usuarioId]: true } })),
      setPrimerosPasos: (usuarioId, estado) => set((s) => ({ primerosPasos: { ...s.primerosPasos, [usuarioId]: estado } })),
      setPeriodo: (periodo) => set({ periodo }),
      setMenuAbierto: (menuAbierto) => set({ menuAbierto }),
      marcarAvisos: (claves) => set((s) => ({ avisosLeidos: sumar(s.avisosLeidos, claves) })),
      sonaronAvisos: (claves) => set((s) => ({ avisosSonados: sumar(s.avisosSonados, claves) })),
      setSonido: (sonido) => set({ sonido }),
      quitarPagoTarjeta: (clave) => set((s) => ({ pagosTarjeta: Object.fromEntries(Object.entries(s.pagosTarjeta).filter(([k]) => k !== clave)) })),
      setLineaEstado: (tarjetaId, linea) => set((s) => ({ lineaEstado: { ...s.lineaEstado, [tarjetaId]: linea } })),
      setInternos: (cuentaId, lista) => set((s) => ({ internos: { ...s.internos, [cuentaId]: lista } })),
      setEstadosTarjeta: (tarjetaId, estados) => set((s) => ({ estadosTarjeta: { ...s.estadosTarjeta, [tarjetaId]: estados } })),
      olvidarEstados: (tarjetas, mes) =>
        set((s) => {
          const [internos, estadosTarjeta, lineaEstado] = [{ ...s.internos }, { ...s.estadosTarjeta }, { ...s.lineaEstado }];
          const queda = (fecha: string) => !fecha.startsWith(mes);
          for (const id of tarjetas) {
            if (internos[id]) internos[id] = internos[id].filter((m) => queda(m.Fecha));
            const e = estadosTarjeta[id];
            if (e) estadosTarjeta[id] = { cierres: e.cierres.filter((c) => queda(c.hasta)), pagos: e.pagos.filter((p) => queda(p.Fecha)) };
            if (lineaEstado[id] && !queda(lineaEstado[id].hasta)) delete lineaEstado[id];
          }
          return { internos, estadosTarjeta, lineaEstado };
        }),
      setImportarSolo: (importarSolo) => set({ importarSolo }),
      setTarjetaPredeterminada: (tarjetaPredeterminada) => set({ tarjetaPredeterminada }),
      alternarTema: () =>
        set((s) => {
          const tema = s.tema === "claro" ? "oscuro" : "claro";
          aplicar(tema);
          return { tema };
        }),
    }),
    { name: "cf_ui", storage: createJSONStorage(almacen), partialize: (s) => ({ ...s, ...(useEjemplo.getState().activo ? useEjemplo.getState().antes : {}) }), onRehydrateStorage: () => (s) => s && aplicar(s.tema) },
  ),
);
