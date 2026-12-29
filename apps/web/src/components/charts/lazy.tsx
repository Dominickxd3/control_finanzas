/* ECharts se descarga aparte: no retrasa la carga inicial. */
import { lazy, Suspense } from "react";
import type { EChartsCoreOption } from "echarts/core";
import { Skeleton } from "@/components/ui/skeleton";

const EChart = lazy(() => import("./echart"));

export function Grafico({ option, className }: { option: EChartsCoreOption; className: string }) {
  return (
    <Suspense fallback={<Skeleton className={className} />}>
      <EChart option={option} className={className} />
    </Suspense>
  );
}
