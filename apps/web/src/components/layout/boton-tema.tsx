import { Moon, Sun } from "lucide-react";
import { useUI } from "@/lib/ui-store";

export function BotonTema({ className = "" }: { className?: string }) {
  const { tema, alternarTema } = useUI();
  const Icono = tema === "claro" ? Moon : Sun;
  const texto = tema === "claro" ? "Modo oscuro" : "Modo claro";
  return (
    <button type="button" onClick={alternarTema} aria-label={texto} className={`flex h-11 items-center gap-3 rounded-lg px-2 text-sm text-muted-foreground hover:bg-muted ${className}`}>
      <Icono className="size-4 shrink-0" />
      <span className="group-data-[collapsible=icon]:hidden">{texto}</span>
    </button>
  );
}
