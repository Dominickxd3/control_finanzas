/* Preferencias de pantalla (Zustand). */
import { create } from "zustand";
import { persist } from "zustand/middleware";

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
  setPagoTarjeta: (clave: string, monto: number) => void;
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
      setPeriodo: (periodo) => set({ periodo }),
      setMenuAbierto: (menuAbierto) => set({ menuAbierto }),
      marcarAvisos: (claves) => set((s) => ({ avisosLeidos: sumar(s.avisosLeidos, claves) })),
      sonaronAvisos: (claves) => set((s) => ({ avisosSonados: sumar(s.avisosSonados, claves) })),
      setSonido: (sonido) => set({ sonido }),
      setPagoTarjeta: (clave, monto) => set((s) => ({ pagosTarjeta: { ...s.pagosTarjeta, [clave]: monto } })),
      setImportarSolo: (importarSolo) => set({ importarSolo }),
      setTarjetaPredeterminada: (tarjetaPredeterminada) => set({ tarjetaPredeterminada }),
      alternarTema: () =>
        set((s) => {
          const tema = s.tema === "claro" ? "oscuro" : "claro";
          aplicar(tema);
          return { tema };
        }),
    }),
    { name: "cf_ui", onRehydrateStorage: () => (s) => s && aplicar(s.tema) },
  ),
);
