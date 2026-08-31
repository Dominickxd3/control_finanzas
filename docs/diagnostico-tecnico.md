# Diagnóstico Técnico — ControlFinanzas (Copiloto Financiero)

> Documento de diagnóstico y plan de implementación (especificación punto 40).
> Estado: FASE 1 y 2 completadas. Revisado el **31/08/2026**.

---

## 1. Arquitectura y stack

| Capa | Tecnología |
|------|-----------|
| Frontend | Next.js 15 (App Router) · React 19 · TypeScript estricto |
| UI | Tailwind CSS v4 · shadcn/ui · Chart.js · sonner |
| Backend | NestJS 10 · TypeORM 0.3 · JWT (passport) |
| Base de datos | SQL Server (driver `mssql`), `synchronize:false` |
| Moneda | Soles peruanos (`S/`), formato `es-PE` |
| Lógica financiera | Motor puro en `backend/src/finanzas/domain/financial-engine.ts` |

**Estructura (resumen)**

```
control_finanzas/
├─ src/                      # Frontend Next.js (App Router)
│  ├─ app/(app)/             #   rutas protegidas (dashboard, transacciones, ahorros, perfil)
│  ├─ app/(auth)/            #   login / registro
│  ├─ components/            #   ui (shadcn) + feature (transacciones, ahorros, layout)
│  ├─ hooks/                 #   use-finanzas-resumen, use-mobile
│  └─ lib/                   #   api, auth-context, format, types, finanzas (cliente)
├─ backend/src/              # API NestJS
│  ├─ auth/ usuarios/ categorias/ transacciones/ metas-ahorro/ dashboard/
│  └─ finanzas/              #   NUEVO contexto acotado del copiloto
│     ├─ domain/financial-engine.ts   # motor puro (SSOT de cálculos)
│     ├─ entities/ dto/ finanzas.service|controller|module
└─ database/
   ├─ schema.sql                       # esquema base (Fase 1)
   └─ migrations/002_copiloto_financiero.sql  # NUEVA migración aditiva
```

---

## 2. Cómo funciona hoy (antes de la refactorización)

- **Registro de ingresos/gastos**: tabla `Transacciones` con `Monto` siempre positivo; el
  signo lo define la categoría (`Tipo 'I' | 'G'`). CRUD en `/api/transacciones`.
- **Cálculo de saldo**: solo en el frontend, en el dashboard (`page.tsx`): filtra por período
  y suma montos por tipo de categoría. El backend expone `/api/dashboard/resumen`.
- **Categorías**: catálogo global (sin `UsuarioId`), seed en `schema.sql`.
- **Metas de ahorro**: tabla `MetasAhorro` con `MontoObjetivo`/`MontoActual` y progreso
  calculado en la API. "Abonar" = `PATCH` con el nuevo `MontoActual` (sin histórico).
- **Dashboard**: KPIs + gráficas calculadas **en el cliente** (Chart.js).

---

## 3. Problemas detectados

1. **Lógica financiera duplicada**: KPIs se calculan en el frontend y el backend, sin un
   único motor → riesgo de resultados distintos.
2. **Asume ingreso mensual**: no existe el concepto de periodicidad (diario/semanal/
   quincenal/irregular) → cálculos incorrectos para usuarios no mensuales.
3. **Confunde REAL vs PROYECTADO**: el dashboard mezcla saldo y proyecciones sin distinguirlos.
4. **Moneda en dólares**: `format.ts` usaba `$`; el producto es peruano (`S/`).
5. **Sin histórico de aportes a metas**: no se puede proyectar la fecha de cumplimiento con
   la tasa real de ahorro.
6. **Gastos recurrentes no modelados**: no hay forma de anticipar obligaciones futuras.
7. **Sin presupuesto ni ahorro objetivo**: no hay "puedes gastar" ni detección de ahorro sobrante.
8. **Sin alertas por categoría** (solo resumen global).
9. **Frontend sin separación de responsabilidades**: páginas muy largas mezclando datos,
   lógica y presentación (el dashboard tenía ~760 líneas).
10. **Sin pruebas**: no existían tests del motor financiero.

---

## 4. Qué se reutilizó

- `src/lib/api.ts` (cliente HTTP con token).
- Entidades `Transaccion`, `MetaAhorro`, `Categoria`, `Usuario`.
- `JwtAuthGuard` global + `@CurrentUser()` para aislamiento por usuario.
- `decimalTransformer` para precisión `DECIMAL(18,2) -> number`.
- Componentes shadcn (Card, Dialog, Button, Progress, Input, etc.).

---

## 5. Qué se modificó / agregó (FASE 2 y 3)

### Motor financiero (SSOT) — `backend/src/finanzas/domain/financial-engine.ts`
Funciones puras, null-safe, con aritmética en centavos:
`calcularProximoIngreso`, `calcularProximosIngresos`, `calcularIngresosProyectados`,
`calcularGastosPendientes`, `calcularDineroActual`, `calcularDineroDisponible`,
`calcularPuedeGastarPorDia`, `calcularProyeccion`, `calcularAhorroPeriodo`,
`calcularAhorroAdicional`, `calcularProgresoMeta`, `calcularFechaEstimada`,
`calcularEscenariosMeta`, `evaluarAlerta`, `simularCompra`, `construirResumen`.

**Principios**: REAL ≠ PROYECTADO ≠ PRESUPUESTADO. Nunca dividir por 30 ciegamente;
el período se deriva de la periodicidad real y los próximos ingresos.

### Migración aditiva — `database/migrations/002_copiloto_financiero.sql`
Tablas nuevas (no toca las existentes):
- `Cuentas` (preparada para fase posterior).
- `FuentesIngreso` (ingresos con periodicidad).
- `GastosRecurrentes` (obligaciones futuras).
- `Presupuestos` (por período y opcionalmente por categoría).
- `AportesMeta` (histórico de aportes).
- `ConfiguracionAhorro` (ahorro objetivo + periodicidad).

### API — `/api/finanzas`
- `GET /finanzas/resumen` → resumen del copiloto (dinero actual/disponible, puedes gastar
  por día, próximo ingreso, gastos pendientes, ahorro, proyección, alertas por categoría,
  fondo de emergencia, metas proyectadas).
- `POST /finanzas/puedo-permitirme` → simulador de compra.
- CRUD: `fuentes`, `gastos-recurrentes`, `presupuestos`, `ahorro`, `cuentas`.

### Metas
- `AportesMeta` se registra al crear con saldo inicial y al abonar (`GET /metas-ahorro/:id/aportes`).

### Frontend
- Moneda a `S/` (`src/lib/format.ts`).
- Tipos del copiloto (`src/lib/types.ts`).
- Cliente tipado (`src/lib/finanzas.ts`) y hook (`src/hooks/use-finanzas-resumen.ts`).

---

## 6. Plan de implementación (por fases)

| Fase | Alcance | Estado |
|------|---------|--------|
| 1 | Análisis del proyecto | ✅ |
| 2 | Modelo financiero (motor) | ✅ |
| 3 | Ingresos con periodicidad | ✅ (tablas + API) |
| 4 | Gastos y recurrencias | ✅ (tablas + API) |
| 5 | Presupuesto inteligente | ✅ (motor + API) |
| 6 | "Puedes gastar" | ✅ (motor + API) |
| 7 | Ahorro | ✅ (motor + API) |
| 8 | Metas (progreso + aportes + proyección) | ✅ |
| 9 | Ahorro sobrante | ✅ (motor + API) |
| 10 | Dashboard | ⏳ (pendiente, en discusión de diseño) |
| 11 | Análisis y proyecciones avanzadas | 🟡 parcial |
| 12 | Pruebas | ✅ (16 tests) |

---

## 7. Riesgos y notas

- **Aplicar la migración**: el proyecto no tiene runner de migraciones (TypeORM
  `synchronize:false`). Hay que ejecutar `002_copiloto_financiero.sql` sobre la BD
  antes de usar `/api/finanzas`.
- **Cuentas**: se dejan listas pero **no** enlazadas a `Transacciones` (requiere decisión
  de diseño → fase posterior).
- **Recurrencia → transacciones reales**: el motor "anticipa" obligaciones como
  *gastos pendientes*, pero aún no genera movimientos reales automáticamente
  (requiere un job/programador; decisión de diseño pendiente).
- **Recomendación financiera**: todas las salidas llevan aviso de simulación, no asesoría.
- **Soles**: se adoptó `S/` con 2 decimales y separador de miles (`es-PE`).