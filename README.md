# FinanzasDon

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

Ejecutar en orden los scripts de `database` que falten: `schema.sql`, `002`, `004`, `005`, `006`, `007`, `008`, `009`, `010`, `011`, `012`, `013`, `014`, `015`, `016`, `017`, `018`, `019`, `020`, `022`, `023`, `024` y `025`. `003` es opcional.
`007_neto_y_tarjeta.sql` agrega los descuentos del sueldo, el ingreso de un solo mes y la tarjeta de cada gasto.
`008_boletas.sql` crea el historial de boletas. Los PDF se leen en el navegador: no se envian ni se guardan.
`009_boleta_ingreso.sql` une cada boleta con el ingreso de Sueldo que registra.
`010_control_accesos.sql` agrega solicitudes, permisos por persona y el registro de ingresos. Al final muestra quien quedo como
administrador: la cuenta mas antigua o la del correo que se escriba en `@Correo`. Despues, todos vuelven a ingresar una vez.
`011_billeteras.sql` permite agregar billeteras digitales (Yape, Plin, Bim, Sip) con saldo propio o vinculadas a una tarjeta.
`012_numeros_anteriores.sql` permite que una tarjeta renovada recuerde sus numeros anteriores para reconocer estados de cuenta antiguos.
`018_hora.sql` guarda la hora de cada pago, cuando la dan los correos o el reporte de Yape.
`020_cambios_tarjeta.sql` guarda que tarjeta era antes cuando el banco la cambia por otra.
`022_estados_tarjeta.sql` guarda los cierres, los totales y los pagos leidos de los estados de cuenta, para verlos igual en cualquier equipo. Sin el, quedan solo en el navegador donde se importaron.
`024_soporte.sql` guarda que administrador entro a mirar que cuenta y cuando; la persona lo ve en Mi perfil. Sin el, esa ayuda sale como no disponible. `026_cambios_soporte.sql` anota tambien que cambio.
`025_importaciones.sql` guarda como salio cada lectura de archivos (sin montos) y las plantillas de boletas por empresa.
`017_motivo.sql` guarda en que se gasto cada pago, aparte del nombre de quien lo recibio.
`015_cuenta_ahorros.sql` guarda los ultimos digitos de la cuenta de ahorros de cada tarjeta de debito.
`013_gratificacion_cts.sql` guarda las boletas de gratificacion y CTS, y agrega esas dos categorias de ingreso.
`014_devoluciones.sql` permite registrar devoluciones: gastos en negativo que se restan de lo gastado. Los ingresos funcionan sin el.

## Control de accesos

- Quien se registra queda pendiente hasta que un administrador lo acepte en "Control de Accesos".
- El administrador bloquea personas, les quita modulos, ve los ingresos (fecha, equipo, IP y ubicacion) y cierra sesiones.
- La ubicacion la entrega el navegador solo si la persona acepta, y unicamente en `localhost` o con `https`.
- En cada persona se ve su configuracion (conexiones y medios de pago con sus 4 ultimos digitos), nunca sus montos ni claves.
- "Entrar a su cuenta" abre la cuenta de otra persona para registrar, editar y eliminar por ella. Queda anotado quien entro, cuando y que cambio.
  La API rechaza con esa sesion cambiar su contrasena, sus conexiones y los permisos.
- A los 5 minutos sin uso se cierra la sesion, tambien con la pagina cerrada o el celular bloqueado (el servidor, a los 7 sin señales).
- "Video de ayuda" publica un video de YouTube: a cada persona le llega como notificacion y debe verlo para continuar (027_videos_ayuda.sql).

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

## Seguridad

- `JWT_SECRET` es obligatorio (16 caracteres o mas): sin el, la API no arranca.
- La API debe entrar a la base con su propio usuario y no con `sa`: `database/021_usuario_app.sql`.
- `DB_ENCRYPT=true` cifra la conexion a la base. SQL Server 2014 necesita antes el Service Pack 3; sin el, no conecta.
- Limites en `apps/api/src/app.setup.ts` (por IP), `jwt-auth.guard.ts` (por usuario) y `auth.service.ts` (intentos por cuenta). Son en memoria: se reinician con la API.
- Los errores tecnicos (scripts o variables que faltan) salen en el registro de la API, nunca en pantalla.
- Publicada (`NODE_ENV=production`), la API solo atiende al propio equipo y CORS solo acepta `APP_URL`.
- IIS: copiar `iis/web.config` junto a `apps/web/dist`. Entrega las pantallas y manda solo `/api` a la API; si esta detenida, se ve la pagina de mantenimiento.
  Despues de cada version hay que volver a copiar `apps/web/dist`.

## Comandos

```
npm install -g pnpm@12.31.0
pnpm install
pnpm dev          # web http://localhost:3000, API http://localhost:3001/api (o el API_PORT de .env)
pnpm test         # pruebas unitarias (Vitest)
pnpm e2e          # pantallas con API simulada (Playwright)
pnpm build
```

Para Playwright la primera vez: `pnpm --filter @cf/web exec playwright install chromium`.

Arquitectura: despues de cambios grandes, `graphify update .`

## Pendiente

- Prisma y Docker: requieren actualizar SQL Server y el servidor.
- Los avisos SSE viven en memoria: con varias instancias de la API se necesitara Redis.

## Leer los avisos del banco (opcional)

Un correo aparte recibe, reenviados, solo los avisos del BCP y de Yape; la API los lee apenas llegan (IMAP IDLE) y repasa cada 3 minutos. Ejecutar `database/016_movimientos_correo.sql`,
agregar al `.env` y reiniciar la API:

```
BUZON_USER=            # el correo creado solo para la app
BUZON_PASSWORD=        # contrasena de aplicacion
BUZON_HOST=            # opcional: imap.gmail.com por defecto
```

Si faltan `BUZON_USER` y `BUZON_PASSWORD`, se lee el mismo Gmail de `SMTP_USER`.
Cada usuario ve en Perfil su propia direccion de reenvio: asi se sabe de quien es cada aviso. Solo se aceptan correos que el servidor
receptor confirma como enviados por el banco (DKIM). Una compra con tarjeta, un Yapeo a celular o un pago con QR crea su gasto (si no estaba ya);
el retiro o aporte del Wardadito y el pago de tarjeta solo se relacionan, no son gastos.

Para los meses anteriores, el usuario reenvia los correos del BCP como adjuntos a su misma direccion, desde el correo con el que entra a la app.
Cada adjunto debe conservar la comprobacion (DKIM) de cuando llego del banco, y se compara con lo ya registrado, tambien si la compra entro por cuotas.

### Bot de Telegram

Un solo bot sirve a todos los usuarios; cada chat solo ve y registra lo de su cuenta.

0. En su equipo el bot queda apagado. Para probarlo ahí ponga `TELEGRAM_LOCAL=si` en `.env` y detenga antes el servicio del servidor (Telegram solo admite uno encendido): atiende únicamente al administrador y a los demás les dice que está en mantenimiento, sin anotar nada.
1. Cree el bot con @BotFather y ponga su llave en `.env`: `TELEGRAM_BOT_TOKEN=`. No la comparta ni la suba al repositorio.
2. Ejecute `database/019_telegram.sql` y reinicie la app.
3. Cada usuario entra a Mi perfil, Conexiones, Telegram, Conectar. Se hace una sola vez: el chat queda conectado. Solo el enlace vence, a los 10 minutos si no se abre.

Se le escribe `gasté 15 en almuerzo`, `ayer pagué 8 de taxi con yape`, `recibí 200 de una venta`, `este mes`, `reporte de noviembre`, `mis tarjetas` o `ultimos`.
Para corregir: `era 18.50`, `editar` o `eliminar`; antes de eliminar pide confirmar.
Se le escribe como a una persona: anota gastos, ingresos y pagos de tarjeta (el mismo registro que «Ya pagué»), corrige, y da reportes escritos o en PDF, de todo o de una sola tarjeta. Las de credito van de cierre a cierre, con los mismos dias que la web, y tambien por mes. Avisa 7 y 3 dias antes y el mismo dia del pago de cada tarjeta, y si se pasa el limite del mes; los avisos usan la tabla de `006_avisos_correo.sql`. El monto exacto por pagar solo esta en la web.

La API consulta a Telegram, asi que el bot responde mientras la app este encendida; no necesita una direccion publica.
