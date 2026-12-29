import { LogOut, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { useConfirmacion } from "@/lib/confirmar";

export function Confirmacion() {
  const { abierta, titulo, detalle, accion, responder } = useConfirmacion();
  const Icono = accion === "Eliminar" ? Trash2 : LogOut;
  return (
    <Dialog open={abierta} onOpenChange={(a) => !a && responder(false)}>
      <DialogContent role="alertdialog" showCloseButton={false} className="gap-0 rounded-2xl p-6 text-center sm:max-w-sm">
        <span className="mx-auto flex size-12 items-center justify-center rounded-full bg-destructive/10 text-destructive">
          <Icono className="size-5" aria-hidden="true" />
        </span>
        <DialogTitle className="mt-4 text-lg font-semibold">{titulo}</DialogTitle>
        <DialogDescription className="mt-1 text-sm break-words">{detalle}</DialogDescription>
        <div className="mt-6 grid grid-cols-2 gap-3">
          <Button variant="outline" className="h-11" onClick={() => responder(false)}>
            Cancelar
          </Button>
          <Button
            className="h-11 bg-destructive text-white hover:bg-destructive/90 dark:text-zinc-950"
            onClick={() => responder(true)}
          >
            {accion}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
