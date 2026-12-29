# Decisiones de diseño

Base: guia diseno-fintech y referencia "Dashboard financiero".

- Fondo blanco en modo claro (pedido expreso; la guia proponia #F5F5F7, que se usa como superficie secundaria).
- Tokens semanticos en `apps/web/src/index.css`; modo oscuro con la paleta de la guia.
- Panel a ancho completo: indicadores, flujo de caja 12 meses, categorias, movimientos, Wallet y metas.
- Variacion: se compara con el mismo tramo del periodo anterior; sin datos previos no se muestra porcentaje.
- "Disponible según registros" es ingresos menos gastos de todo lo registrado (no cambia con el periodo), no el saldo del banco.
- Tarjetas estilo Apple Pay: color segun el nivel del alias (Gold, Platinum, Black) o el banco (`apps/web/src/lib/bancos.ts`), sin logos; marca en texto (Visa, Mastercard, American Express); al agregar una se muestra "Listo".
- Menu lateral igual al de RutasGP: opcion activa en negro, grupos, el logo lo contrae (se recuerda) y menu de usuario al pie.
- Todas las pantallas siguen la guia de Grupo Pecuario: negro para la accion principal, botones pildora, radios 8/12/16, tablas en escritorio y tarjetas en movil. Piezas comunes en `apps/web/src/components/comun.tsx`.
- Inicio de sesion y registro: formulario a la izquierda e ilustracion propia a la derecha, como RutasGP.
- Iconos por categoria (`lib/categorias.ts`) y movimiento corto: filas que entran, pastilla que se desliza y barras que se llenan. Se apaga con `prefers-reduced-motion`.
- Plan del mes (ingreso y gasto maximo): se pide al ingresar si falta y se cambia en Transacciones o Perfil. Es una referencia; no suma al disponible.
- Notificaciones: se calculan con `calcularAvisos` de `@cf/shared`, igual en la pantalla y en los correos, y lo leido se recuerda en ese navegador.
- Tecla G: cuadricula de 8 puntos.

Pendiente: consumo y disponible por tarjeta (los movimientos no se asocian a tarjetas), agrupacion por fecha y
busqueda en Movimientos, rediseño de las pantallas secundarias.
