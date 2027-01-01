# Decisiones de diseño

Base: guia diseno-fintech y referencia "Dashboard financiero".

- Fondo blanco en modo claro (pedido expreso; la guia proponia #F5F5F7, que se usa como superficie secundaria).
- Tokens semanticos en `apps/web/src/index.css`; modo oscuro con la paleta de la guia.
- Panel a ancho completo: indicadores, flujo de caja 12 meses, categorias, movimientos, Wallet y metas.
- Variacion: se compara con el mismo tramo del periodo anterior; sin datos previos no se muestra porcentaje.
- "Disponible según registros" es ingresos menos gastos de todo lo registrado (no cambia con el periodo), no el saldo del banco.
- Tarjetas estilo Apple Pay: color segun el nivel del alias (Gold, Platinum, Black) o el banco (`apps/web/src/lib/bancos.ts`), sin logos; marca en texto (Visa, Mastercard, American Express); al agregar una se muestra "Listo".
- Menu lateral igual al de RutasGP: opcion activa en blanco con borde, grupos, el logo lo contrae (se recuerda) y menu de usuario al pie.
- Todas las pantallas siguen la guia de Grupo Pecuario: botones pildora blancos con borde y texto negro (pedido expreso; el usuario rechazo los de color), el principal con borde mas marcado y seminegrita, radios 8/12/16, tablas en escritorio y tarjetas en movil. Piezas comunes en `apps/web/src/components/comun.tsx`.
- Inicio de sesion y registro: formulario a la izquierda e ilustracion propia a la derecha, como RutasGP.
- Iconos por categoria (`lib/categorias.ts`) y movimiento corto: filas que entran, pastilla que se desliza y barras que se llenan. Se apaga con `prefers-reduced-motion`.
- Plan del mes (ingreso y gasto maximo): se pide al ingresar si falta y se cambia en Transacciones o Perfil. Es una referencia; no suma al disponible.
- Notificaciones: se calculan con `calcularAvisos` de `@cf/shared`, igual en la pantalla y en los correos, y lo leido se recuerda en ese navegador.
- Tecla G: cuadricula de 8 puntos.

Pendiente: consumo y disponible por tarjeta (los movimientos no se asocian a tarjetas), agrupacion por fecha y
busqueda en Movimientos, rediseño de las pantallas secundarias.

## Reportes y Wallet

- Reportes va de lo más a lo menos importante: gastos del periodo con su gráfico; ingresos, balance y medios de pago al costado; categorías y mayores gastos debajo. Las tarjetas de resumen no llevan fondo de color. Los gastos por día van en un calendario y por mes en barras. Los pagos de tarjeta que están en «Otros gastos» tienen su propio aviso: se revisan, no se clasifican.
- El color sale de los datos: cada categoría usa su `Color` y cada tarjeta su diseño, siempre junto al nombre y el monto.
- Tocar una categoría, un medio de pago o una barra filtra lo demás; tocarlo de nuevo quita el filtro. Excel y PDF exportan todo el periodo.
- Las tarjetas van primero en el Wallet. A la derecha (en móvil, debajo) va el detalle de la elegida: primero cuánto pagar con su desglose y después las cuotas junto a los últimos movimientos; el uso de la línea, Editar y Eliminar van bajo las tarjetas. Las cuotas llevan un anillo de avance y las cuotas que vienen por mes, en el color de la tarjeta elegida (`.color-tarjeta`); sin cuotas, ese lugar muestra el gasto por mes. En pantallas anchas todo llena el alto. El formulario se abre en una ventana. Inicio resume los próximos pagos; sin cuotas, esa parte no aparece.
- Billeteras (Yape, Plin, Bim, Sip): van en el mismo Wallet, con el logo oficial (`apps/web/src/lib/billeteras.ts`, a pedido del usuario) y sin número. El detalle empieza por el saldo, o por la tarjeta de donde sale el dinero. Agregar saldo no es un gasto ni un ingreso; lo pagado con una billetera vinculada también cuenta en lo que se debe de esa tarjeta.
- Importar acepta PDF, .xlsx y .csv, también en billeteras. En débito y billeteras el signo menos es un gasto. Si el banco nombra una billetera vinculada, el gasto queda en ella; si lleva saldo propio, es una recarga y no se marca. Lo ya registrado con otro medio lo dice y tampoco se marca. Importar no cambia el saldo anotado. El formato de Yape está confirmado con un reporte real. Lo recibido en una cuenta o billetera se propone como ingreso; "Me devolvieron" lo guarda como un gasto en negativo (`014_devoluciones.sql`), que se resta de todos los totales.
- El BCP entrega varios meses en un solo PDF. Cada estado se lee con su propio periodo (de ahí sale el año) y se compara con su total. La lista muestra un estado por vez y permite dejarlo fuera; en automático, un archivo con varios estados siempre pide confirmar. La tarjeta se reconoce por los últimos 4 dígitos del archivo, aunque se haya abierto otra; una cuenta de ahorros se propone para la única de débito de ese banco. Siempre se puede cambiar antes de guardar. Una tarjeta renovada recuerda sus números anteriores ("Sí, es la misma" al importar, o Editar tarjeta).
- Deshacer una importación: al subir otra vez el archivo se reconocen sus gastos por el texto, la fecha y el monto exactos del banco, y se pasan a la tarjeta correcta o se retiran. Lo anotado a mano no se toca. En una cuenta no son gasto las transferencias entre cuentas propias, Warda ni el pago de la tarjeta.
- Ninguna ventana se cierra al hacer clic afuera; sí con la X, Cancelar, al guardar o con Escape. Los menús y la campana sí se cierran.
- Avisos de pago: resumen 7 días antes, 3 días antes, 1 día antes y el mismo día. Nada más, y ninguno si ya está pagada.
- Todo lo fijo a un borde respeta `env(safe-area-inset-*)`: la aplicación instalada ocupa también el notch y la barra de gestos.
- Reporte en PDF (`lib/pdf-reporte.ts`): inspirado en el estado de cuenta que le gusta al usuario, sin la marca del banco. Primera hoja con el resumen y después el detalle; tablas redondeadas con filas alternadas y total. El adorno es la línea del logo propio.

## Control de accesos

- Personas sigue el orden del Wallet: a la izquierda (en móvil, arriba) se elige y a la derecha va el detalle, con acciones, módulos y actividad reciente. El buscador aparece desde 6 personas.
- Ingresos muestra primero las sesiones abiertas y después el historial. Se anota solo: no se crea ni se edita, y una sesión abierta se cierra antes de borrar su registro.
- Nadie cambia ni elimina su propio acceso, y una cuenta con información guardada no se elimina: se bloquea.
- Las reglas están en `administracion.service.ts` (API); las acciones de pantalla, en `lib/use-accesos.ts`; cada sección, en `components/accesos/`.
