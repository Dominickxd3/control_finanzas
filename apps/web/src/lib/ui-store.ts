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
  setPeriodo: (p: Periodo) => void;
  setMenuAbierto: (abierto: boolean) => void;
  marcarAvisos: (claves: string[]) => void;
  sonaronAvisos: (claves: string[]) => void;
  setSonido: (activo: boolean) => void;
  alternarTema: () => void;
};

const aplicar = (tema: Tema) => document.documentElement.classList.toggle("dark", tema === "oscuro");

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
      setPeriodo: (periodo) => set({ periodo }),
      setMenuAbierto: (menuAbierto) => set({ menuAbierto }),
      marcarAvisos: (claves) => set((s) => ({ avisosLeidos: sumar(s.avisosLeidos, claves) })),
      sonaronAvisos: (claves) => set((s) => ({ avisosSonados: sumar(s.avisosSonados, claves) })),
      setSonido: (sonido) => set({ sonido }),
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
