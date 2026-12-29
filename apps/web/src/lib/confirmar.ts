/* Confirmacion propia, en lugar de window.confirm. La dibuja <Confirmacion /> en App. */
import { create } from "zustand";

type Pregunta = { abierta: boolean; titulo: string; detalle: string; accion: string; responder: (si: boolean) => void };

export const useConfirmacion = create<Pregunta>()(() => ({
  abierta: false,
  titulo: "",
  detalle: "",
  accion: "Eliminar",
  responder: () => {},
}));

export function confirmar(titulo: string, detalle: string, accion = "Eliminar"): Promise<boolean> {
  useConfirmacion.getState().responder(false); // cancela una pregunta anterior sin responder
  return new Promise((resolve) => {
    useConfirmacion.setState({
      abierta: true,
      titulo,
      detalle,
      accion,
      responder: (si) => {
        useConfirmacion.setState({ abierta: false });
        resolve(si);
      },
    });
  });
}
