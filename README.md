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

Ejecutar en orden los scripts de `database` que falten: `schema.sql`, `002`, `004`, `005`, `006`, `007`, `008`, `009`, `010`, `011`, `012`, `013`, `014`, `015`, `016`, `017`, `018`, `019` y `020`. `003` es opcional.
`007_neto_y_tarjeta.sql` agrega los descuentos del sueldo, el ingreso de un solo mes y la tarjeta de cada gasto.
`008_boletas.sql` crea el historial de boletas. Los PDF se leen en el navegador: no se envian ni se guardan.
`009_boleta_ingreso.sql` une cada boleta con el ingreso de Sueldo que registra.
`010_control_accesos.sql` agrega solicitudes, permisos por persona y el registro de ingresos. Al final muestra quien quedo como
administrador: la cuenta mas antigua o la del correo que se escriba en `@Correo`. Despues, todos vuelven a ingresar una vez.
`011_billeteras.sql` permite agregar billeteras digitales (Yape, Plin, Bim, Sip) con saldo propio o vinculadas a una tarjeta.
`012_numeros_anteriores.sql` permite que una tarjeta renovada recuerde sus numeros anteriores para reconocer estados de cuenta antiguos.
`018_hora.sql` guarda la hora de cada pago, cuando la dan los correos o el reporte de Yape.
`020_cambios_tarjeta.sql` guarda que tarjeta era antes cuando el banco la cambia por otra.
`017_motivo.sql` guarda en que se gasto cada pago, aparte del nombre de quien lo recibio.
`015_cuenta_ahorros.sql` guarda los ultimos digitos de la cuenta de ahorros de cada tarjeta de debito.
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

1. Cree el bot con @BotFather y ponga su llave en `.env`: `TELEGRAM_BOT_TOKEN=`. No la comparta ni la suba al repositorio.
2. Ejecute `database/019_telegram.sql` y reinicie la app.
3. Cada usuario entra a Mi perfil, Conexiones, Telegram, Conectar. Se hace una sola vez: el chat queda conectado. Solo el enlace vence, a los 10 minutos si no se abre.

Se le escribe `gasté 15 en almuerzo`, `ayer pagué 8 de taxi con yape`, `recibí 200 de una venta`, `este mes`, `reporte de noviembre`, `mis tarjetas` o `ultimos`.
Para corregir: `era 18.50`, `editar` o `eliminar`; antes de eliminar pide confirmar.
Se le escribe como a una persona: anota gastos, ingresos y pagos de tarjeta (el mismo registro que «Ya pagué»), corrige, y da reportes escritos o en PDF, de todo o de una sola tarjeta. Las de credito van de cierre a cierre, con los mismos dias que la web, y tambien por mes. Avisa 7 y 3 dias antes y el mismo dia del pago de cada tarjeta, y si se pasa el limite del mes; los avisos usan la tabla de `006_avisos_correo.sql`. El monto exacto por pagar solo esta en la web.

La API consulta a Telegram, asi que el bot responde mientras la app este encendida; no necesita una direccion publica.

### Bot de WhatsApp (Meta Cloud API)

Opcional, independiente de Telegram. Un solo número para todos los usuarios; cada
persona conserva su propia cuenta y conversación. Requiere SQL Server con los
scripts anteriores, incluyendo control de accesos (010), y ejecutar
`database/021_whatsapp.sql`. No modifica movimientos ni tablas de Telegram.

Configure el **.env de la raíz** (nunca suba valores reales a Git):

```dotenv
WHATSAPP_ENABLED=false
WHATSAPP_FREE_SERVICE_CONFIRMED=false
WHATSAPP_API_VERSION=v25.0
WHATSAPP_BOT_NUMBER=
WHATSAPP_PHONE_NUMBER_ID=
WHATSAPP_BUSINESS_ACCOUNT_ID=
WHATSAPP_ACCESS_TOKEN=
WHATSAPP_VERIFY_TOKEN=
WHATSAPP_APP_SECRET=
```

- Use los datos de Configuración de API en Meta. El número del bot lleva código
  de país y dígitos, sin `+`. El token de verificación es un secreto aleatorio
  elegido por usted, distinto del access token y App Secret.
- Exponga únicamente el webhook (HTTPS público, por ejemplo un túnel inverso)
  y configure en Meta `https://SU_HOST/api/whatsapp/webhook`, con `WHATSAPP_VERIFY_TOKEN`.
  Suscriba el campo `messages` de la cuenta WhatsApp Business y habilite
  `WHATSAPP_ENABLED=true`. No se expone SQL Server a Internet.
- Antes de activar `WHATSAPP_FREE_SERVICE_CONFIRMED=true`, compruebe en
  https://business.whatsapp.com/products/platform-pricing las condiciones
  aplicables a su cuenta y país. Sin confirmación manual no se envía nada.
  No se usan plantillas, ni recordatorios automáticos, ni envíos fuera de la
  ventana de atención de 24 h (margen de un minuto). No se garantiza una tarifa
  cero si Meta modifica su política. El entorno de prueba tiene restricciones
  propias de Meta. Puede cambiar al número definitivo actualizando los cuatro
  identificadores/credenciales asociados y reiniciando la API; revise la suscripción.
- Mi perfil → Conexiones → WhatsApp: introduzca el número personal y abra el
  mensaje prellenado. Envíelo desde ese mismo número antes de cinco minutos.
  El código se guarda como hash, es de un solo uso y no permite tomar una
  vinculación existente. La desconexión revoca el acceso; no elimina transacciones.
- El mismo motor de Telegram registra gastos, ingresos, pagos, correcciones y
  reportes. Las opciones se presentan como códigos de un solo uso durante 10
  minutos; PDF se transmite a través de Meta. Solo texto de entrada por ahora.
  No envíe por chat números completos de tarjetas/cuentas, claves ni PIN.
- El webhook valida la firma sobre el cuerpo original, el WABA y el Phone Number
  ID. Persiste solo el ID del mensaje para prevenir duplicados (sin contenido).
  Reclama el ID antes de procesar: si la API se cae después de reclamarlo, el
  mensaje no se repite automáticamente; revise los movimientos antes de reenviar.
- Despliegue inicial: **una instancia de la API**. La cola por número y los
  estados de conversación son en memoria, igual que Telegram. Reiniciar olvida
  preguntas pendientes, no vínculos ni los IDs de mensajes ya reclamados.
  Para varias instancias se requiere cola/estado compartidos y control distribuido.
- Configure una política de retención de IDs que considere el plazo de reintento
  de Meta; no borre IDs recientes. No se registra texto ni contenido de reportes
  en las tablas nuevas. Los mensajes y documentos se procesan por Meta.
