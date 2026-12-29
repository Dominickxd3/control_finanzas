import type { ComponentProps } from "react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

/** Importe en soles: simbolo fijo, cifra grande y sin las flechas del navegador. */
export function CampoMonto({ className, ...props }: ComponentProps<"input">) {
  return (
    <div className="relative">
      <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 left-4 flex items-center text-lg font-medium text-muted-foreground">S/</span>
      <Input
        type="number"
        inputMode="decimal"
        min="0.01"
        step="0.01"
        placeholder="0.00"
        className={cn(
          "h-14 rounded-xl pr-4 pl-12 text-xl font-semibold tabular-nums [appearance:textfield] placeholder:font-normal md:text-xl [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none",
          className,
        )}
        {...props}
      />
    </div>
  );
}
