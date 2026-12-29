# Traspaso a Claude Code (28/12/2026)

Responder en español, tratando al usuario de usted. No hacer commit ni push sin su autorizacion. No mostrar secretos de .env.

## Estado
- Rama `migracion-vite-fastify`; nada confirmado (sin commit). Respaldos en `_respaldo/`.
- pnpm + Turborepo: `apps/web` (React 19, Vite, TanStack Query, Zustand, ECharts, shadcn/ui, PWA), `apps/api` (NestJS + Fastify, SWC, TypeORM), `packages/shared` (Zod).
- SQL Server 2014 (requiere VPN). Por eso TypeORM y no Prisma ni Docker.
- Arranque: `iniciar-local.bat` (instala/actualiza y levanta web 3000 y API 3001; logs en web.log y api.log).
- Instalado y en marcha en el equipo del usuario.

## Diseno
- Ver `docs/diseno.md`. Fondo blanco, color principal grafito (el usuario rechazo el azul), verde ingresos, rojo gastos, modo oscuro. Sin PAN completo, CVV ni PIN.

## Pendiente
- Asociar movimientos a tarjetas (consumo y disponible).
- Busqueda y agrupacion por fecha en Movimientos.
- Redisenar Wallet, Transacciones, Metas, Perfil y login.
- Carpetas antiguas que hayan quedado (p. ej. `backend/`): revisar y mover a `_respaldo/`.
- Google: falta que el usuario cree el ID de cliente y lo agregue al `.env` (`GOOGLE_CLIENT_ID`).
