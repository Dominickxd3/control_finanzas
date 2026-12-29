import { useState } from "react";
import { consumoTarjeta } from "@cf/shared";
import { FileUp, Pencil, Plus, Trash2 } from "lucide-react";
import { motion } from "motion/react";
import { proximaFecha } from "@/lib/periodo";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { useTransacciones } from "@/lib/data";
import { formatMoney } from "@/lib/format";
import { CaraTarjeta } from "@/components/tarjetas/cara";
import { disenoTarjeta } from "@/lib/bancos";
import type { Tarjeta } from "@/lib/types";

/* Tarjetas apiladas estilo Apple Pay, con el diseño de cada producto (lib/tarjetas-catalogo). Sin logos ni numeros completos. */

function importe(t: Tarjeta, valor: number) {
  return new Intl.NumberFormat("es-PE", { style: "currency", currency: t.Moneda }).format(valor);
}

/** Lo pagado con la tarjeta segun los gastos registrados; no es el saldo del banco. */
function Consumo({ t }: { t: Tarjeta }) {
  const { data = [] } = useTransacciones();
  const { total, desde } = consumoTarjeta(t, data, new Date());
  // Los gastos se registran en soles: con una linea en dolares no hay porcentaje
  const pct = t.Tipo === "C" && t.Moneda === "PEN" && t.LineaCredito ? (total / t.LineaCredito) * 100 : null;
  return (
    <section aria-label="Consumo de la tarjeta" className="mt-4 flex flex-col gap-2 border-t border-border pt-4">
      <p className="flex items-baseline justify-between gap-3">
        <span className="text-sm text-muted-foreground">Usado {t.DiaCorte ? `desde el ${desde.toLocaleDateString("es-PE", { day: "numeric", month: "short" })}` : "este mes"}</span>
        <strong className="text-lg font-semibold tabular-nums">{formatMoney(total)}</strong>
      </p>
      {pct != null && (
        <>
          <Progress value={Math.min(pct, 100)} aria-label="Línea usada" className={`h-2 bg-border ${pct > 100 ? "mes-pasado" : ""}`} />
          <p className="text-xs text-muted-foreground tabular-nums">{pct > 0 && pct < 1 ? "Menos de 1" : Math.round(pct)} % de su línea, según los gastos que registró</p>
        </>
      )}
    </section>
  );
}

type WalletProps = { tarjetas: Tarjeta[]; onGasto?: (t: Tarjeta) => void; onImportar?: (t: Tarjeta) => void; onEdit?: (t: Tarjeta) => void; onDelete?: (t: Tarjeta) => void };

export function Wallet({ tarjetas, onGasto, onImportar, onEdit, onDelete }: WalletProps) {
  const [elegida, setElegida] = useState<number | null>(null);
  const actual = tarjetas.find((t) => t.Id === elegida) ?? tarjetas[tarjetas.length - 1];
  if (!actual) return null;
  // La tarjeta elegida pasa al frente de la pila
  const pila = [...tarjetas.filter((t) => t.Id !== actual.Id), actual];

  return (
    <div className="mx-auto w-full max-w-sm">
      <div>
        {pila.map((t, i) => {
          const { fondo: [inicio, fin], dibujo } = disenoTarjeta(t.Banco, t.Alias, t.Tipo);
          return (
          <motion.button
            layout
            transition={{ duration: 0.2 }}
            key={t.Id}
            type="button"
            aria-pressed={t.Id === actual.Id}
            onClick={() => setElegida(t.Id)}
            style={{
              background: `linear-gradient(115deg, ${inicio} ${dibujo === "ondas" ? 10 : 35}%, ${fin})`,
              // La sombra de arriba separa dos tarjetas del mismo color
              boxShadow: `0 -2px 8px rgb(0 0 0 / 0.22), 0 10px 24px -10px ${dibujo === "plumas" ? "#235a8c" : inicio}`,
              // Deja a la vista el encabezado de la tarjeta de atras
              marginTop: i > 0 ? "calc(-63.05% + 52px)" : undefined,
            }}
            className="relative block aspect-[1.586] w-full overflow-hidden rounded-xl text-left outline-none focus-visible:ring-3 focus-visible:ring-ring"
          >
            <CaraTarjeta t={t} />
          </motion.button>
          );
        })}
      </div>

      <p className="mt-4 text-sm font-medium">{actual.Tipo === "C" ? "Crédito" : "Débito"} · {actual.Moneda === "PEN" ? "Soles" : "Dólares"}</p>
      <Consumo t={actual} />

      <dl className="mt-4 grid grid-cols-3 gap-3 border-t border-border pt-4 text-xs">
        {actual.Tipo === "C" ? (
          <>
            <div>
              <dt className="text-muted-foreground">Línea</dt>
              <dd className="font-semibold tabular-nums">
                {actual.LineaCredito == null ? "—" : importe(actual, actual.LineaCredito)}
              </dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Próximo corte</dt>
              <dd className="font-semibold">{actual.DiaCorte ? proximaFecha(actual.DiaCorte) : "—"}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Próximo pago</dt>
              <dd className="font-semibold">{actual.DiaPago ? proximaFecha(actual.DiaPago) : "—"}</dd>
            </div>
          </>
        ) : (
          <div className="col-span-3 text-muted-foreground">Débito: sin fechas de corte ni de pago.</div>
        )}
      </dl>
      {onGasto && (
        <Button className="mt-4 h-11 w-full" onClick={() => onGasto(actual)}>
          <Plus /> Registrar gasto con esta tarjeta
        </Button>
      )}
      {onImportar && (
        <Button variant="outline" className="mt-3 h-11 w-full" onClick={() => onImportar(actual)}>
          <FileUp /> Importar estado de cuenta
        </Button>
      )}
      {(onEdit || onDelete) && (
        <div className="mt-4 flex gap-3">
          {onEdit && (
            <Button variant="outline" className="h-11 flex-1" aria-label={`Editar ${actual.Alias}`} onClick={() => onEdit(actual)}>
              <Pencil /> Editar
            </Button>
          )}
          {onDelete && (
            <Button variant="outline" className="h-11 flex-1 text-destructive hover:text-destructive" aria-label={`Eliminar ${actual.Alias}`} onClick={() => onDelete(actual)}>
              <Trash2 /> Eliminar
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
