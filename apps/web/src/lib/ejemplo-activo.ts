import { create } from "zustand";

import type { Periodo } from "@/lib/ui-store";

/** Mientras dura el recorrido, las pantallas muestran datos ficticios y nada se guarda (ver api.ts). `antes`: sus preferencias, para dejarlas igual */
export const useEjemplo = create<{ activo: boolean; antes: { periodo?: Periodo; tarjetaPredeterminada?: number | null } }>()(() => ({ activo: false, antes: {} }));
