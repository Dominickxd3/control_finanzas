# ControlFinanzas

Control de gastos personales, tarjetas y metas de ahorro.

## Estructura (pnpm + Turborepo)

| Carpeta | Contenido |
|---|---|
| `apps/web` | React + Vite (SPA/PWA), Tailwind, shadcn/ui, TanStack Query, Zustand, ECharts, Motion |
| `apps/api` | NestJS + Fastify, TypeORM, SQL Server, SSE |
| `packages/shared` | Esquemas Zod usados por la web y la API |
| `database` | Scripts SQL (compatibles con SQL Server 2014) |
| `graphify-out` | Grafo de arquitectura (Graphify) |

## Requisitos

Node.js 22.22 o superior y el archivo `.env` en la raiz (`DB_*`, `JWT_SECRET`, `API_PORT`).

## Base de datos

Ejecutar en orden los scripts de `database` que falten: `schema.sql`, `002`, `004`, `005`, `006`, `007`, `008`, `009`, `010`, `011`, `012` y `013`. `003` es opcional.
`007_neto_y_tarjeta.sql` agrega los descuentos del sueldo, el ingreso de un solo mes y la tarjeta de cada gasto.
`008_boletas.sql` crea el historial de boletas. Los PDF se leen en el navegador: no se envian ni se guardan.
`009_boleta_ingreso.sql` une cada boleta con el ingreso de Sueldo que registra.
`010_control_accesos.sql` agrega solicitudes, permisos por persona y el registro de ingresos. Al final muestra quien quedo como
administrador: la cuenta mas antigua o la del correo que se escriba en `@Correo`. Despues, todos vuelven a ingresar una vez.
`011_billeteras.sql` permite agregar billeteras digitales (Yape, Plin, Bim, Sip) con saldo propio o vinculadas a una tarjeta.
`012_numeros_anteriores.sql` permite que una tarjeta renovada recuerde sus numeros anteriores para reconocer estados de cuenta antiguos.
`013_gratificacion_cts.sql` guarda las boletas de gratificacion y CTS, y agrega esas dos categorias de ingreso.
`014_devoluciones.sql` permite registrar devoluciones: gastos en negativo que se restan de lo gastado. Los ingresos funcionan sin el.

## Control de accesos

- Quien se registra queda pendiente hasta que un administrador lo acepte en "Control de Accesos".
- El administrador bloquea personas, les quita modulos, ve los ingresos (fecha, equipo, IP y ubicacion) y cierra sesiones.
- La ubicacion la entrega el navegador solo si la persona acepta, y unicamente en `localhost` o con `https`.

## Ingreso con Google (opcional)

En Google Cloud, crear un ID de cliente de OAuth de tipo "Aplicacion web" con `http://localhost:3000` (y la direccion publica, si hay)
como origen autorizado. Agregarlo al `.env` y reiniciar la API: `GOOGLE_CLIENT_ID=`

## Avisos por correo (opcional)

Ejecutar `database/006_avisos_correo.sql`, agregar al `.env` y reiniciar la API. Cada usuario los activa en Perfil.

```
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_USER=
SMTP_PASSWORD=
APP_URL=            # opcional: direccion de la app para el boton del correo
```

Con Gmail, `SMTP_PASSWORD` es una contrasena de aplicacion, no la de la cuenta. La API revisa cada hora, de 8:00 a 21:59,
y solo mientras esta encendida.

## Comandos

```
npm install -g pnpm@12.31.0
pnpm install
pnpm dev          # web http://localhost:3000, API http://localhost:3001/api
pnpm test         # pruebas unitarias (Vitest)
pnpm e2e          # pantallas con API simulada (Playwright)
pnpm build
```

Para Playwright la primera vez: `pnpm --filter @cf/web exec playwright install chromium`.

Arquitectura: despues de cambios grandes, `graphify update .`

## Pendiente

- Prisma y Docker: requieren actualizar SQL Server y el servidor.
- Los avisos SSE viven en memoria: con varias instancias de la API se necesitara Redis.
