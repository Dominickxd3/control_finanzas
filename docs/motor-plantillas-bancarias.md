# Motor de importación bancaria local

## Flujo
PDF.js obtiene texto y matrices de transformación en el navegador; las líneas conservan
página, dimensiones, rotación, línea base, anchos/alturas y posición inicial/final.
El paquete shared reconoce un perfil versionado, lee resumen y tablas, y devuelve
diagnóstico de conciliación. Si la estructura es legible pero no concilia, conserva los movimientos posicionales
para revisión. Si no puede completar la estructura, conserva el lector general. No se envía el PDF ni la contraseña, no hay IA, OCR, API de
pago ni dependencia nueva de producción.

Los perfiles se registran en `packages/shared/src/bancos/plantillas.ts` con Zod.
Cada versión declara encabezados, columnas por moneda, fechas, secciones, etiquetas
de resumen, campos obligatorios, subtotales y excepciones. No acepta código o regex
aportado por el usuario. Para crear un perfil nuevo se agrega al registro, con pruebas
independientes; no se editan versiones previamente publicadas.

## Reglas de validación
- Detección por varios encabezados; empate y formato desconocido requieren revisión.
- Distingue valores ausentes de cero explícito.
- Concilia por separado PEN y USD en céntimos: saldo anterior + compras + cargos -
  pagos - devoluciones = facturado. Sin saldos explícitos en ambas monedas no hay
  validación estricta. El pago total PEN debe coincidir con el facturado.
- Interbank: subtotales por sección, con pagos positivos o negativos.
- BCP: las cuotas agregadas se desglosan solo con detalle completo que coincide
  por moneda; fecha de operación y de proceso se conservan para revisión.
- Varias monedas en una fila no se pisan; dos compras iguales siguen siendo dos filas.
- Páginas sin texto, cuotas no contempladas, fechas inválidas, subtotales faltantes,
  varias facturaciones y columnas ambiguas requieren revisión manual.
- Una coincidencia del lector genérico no autoriza registro automático de PDF.
  Las horas y pagos no se actualizan al abrir un PDF: se espera confirmación.
  Los metadatos de facturación/linea requieren conciliación posicional y tarjeta
  inequívoca. Excel conserva su lector y flujo previo.

## Estado de perfiles y limitaciones
| Perfil | Versión | Evidencia | Automático |
|---|---|---|---|
| BCP crédito Visa | 2 | Filas sintéticas y PDF digital generado | No |
| Interbank crédito secciones | 1 | Filas sintéticas y PDF digital generado | No |

No se declara compatibilidad con PDFs reales ni todos los formatos del banco.
Los perfiles experimentales pueden mostrar movimientos conciliados y dejar
confirmarlos manualmente. Para promover un perfil a `muestras: "verificadas"`,
primero comparar todos los movimientos y campos con estados bancarios representativos
anonimizados, incluyendo una muestra no utilizada para configurar las reglas.
Nunca incluir PDF personales en Git. El flujo automático también requiere 100% de
las reglas, tabla y resumen conciliados, tarjeta de crédito inequívoca y las
comprobaciones existentes del importador.

No hay soporte nuevo para PDF escaneado, encabezados complejos no reconocidos,
múltiples ciclos en un perfil estricto, todos los planes de cuotas o cuentas de
ahorro. Para estos casos, el lector general sigue disponible como propuesta, sin
autorizar importación PDF automática. El esquema SQL y la persistencia actual
de movimientos/pagos no se migran con este cambio; USD se conserva en la lectura,
pero el guardado de compras mantiene la conversión manual a soles y el modelo
existente de pagos PEN.

## Referencias
- [Bank Statement Processor](https://github.com/longieirl/bankstatementprocessor)
  (Apache-2.0): arquitectura de perfiles y detectores.
- [finanzas-personales](https://github.com/Bardox30/finanzas-personales) (MIT):
  agrupación posicional y conciliación exacta.
- [interbank-statements](https://github.com/diegosalasmartinez/interbank-statements)
  (MIT): secciones, subtotales y resolución del año.
- [PDF.js](https://github.com/mozilla/pdf.js) (Apache-2.0): dependencia ya existente.

Implementación propia TypeScript; no se incorporaron archivos, código fuente ni
documentos de estos proyectos. Las pruebas generan datos ficticios, sin descargar
estados reales de terceros.

## Pruebas
```sh
pnpm --filter @cf/shared test
pnpm --filter @cf/shared build
pnpm --filter @cf/web test
pnpm --filter @cf/web typecheck
pnpm --filter @cf/api typecheck
```

La suite existente del API presenta un fallo en el reporte por tarjeta de Telegram;
se reprodujo también con el código anterior de shared (commit 86ecd44). No se
modificó Telegram.
