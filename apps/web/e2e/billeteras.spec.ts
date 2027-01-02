/* Billeteras digitales, con la API simulada. */
import { expect, test, type Page } from "@playwright/test";
import escribir from "write-excel-file/node";

const hoy = new Date().toLocaleDateString("sv-SE");
const comida = { Id: 2, Nombre: "Alimentacion", Tipo: "G", Icono: null, Color: "#1e3a8a" };
const gasto = (Id: number, Monto: number, Descripcion: string, TarjetaId: number) =>
  ({ Id, UsuarioId: 1, CategoriaId: 2, Monto, Fecha: `${hoy}T00:00:00.000Z`, Descripcion, TarjetaId, categoria: comida });
const base = { Marca: null, Moneda: "PEN", LineaCredito: null, DiaCorte: null, DiaPago: null };
const billetera = (Id: number, Banco: string, extra = {}) => ({ ...base, Id, Banco, Alias: Banco.toUpperCase(), Tipo: "B", Ultimos4: null, VinculadaId: null, Fondos: null, ...extra });
const TARJETAS = [
  { ...base, Id: 1, Banco: "Interbank", Alias: "COMPRAS", Tipo: "C", Ultimos4: "0937", Marca: "VISA", LineaCredito: 1000, DiaCorte: 28, DiaPago: 15 },
  billetera(2, "Yape", { Fondos: 200 }), billetera(3, "Plin", { VinculadaId: 1 }), billetera(4, "Bim"), billetera(5, "Sip", { Alias: "PERSONAL", Fondos: 50 }),
];

async function preparar(page: Page, extra: Record<string, unknown> = {}) {
  const enviados: [string, string, unknown][] = [];
  await page.addInitScript(() => {
    localStorage.setItem("cf_token", "prueba");
    localStorage.setItem("cf_user", JSON.stringify({ id: 1, nombre: "Usuario Demo", email: "demo@ejemplo.test" }));
  });
  const datos: Record<string, unknown> = {
    tarjetas: TARJETAS, categorias: [comida], boletas: [], "importaciones/plantillas": [], "metas-ahorro": [],
    transacciones: [gasto(1, 25.5, "Almuerzo", 2), gasto(2, 60, "Mercado", 3), gasto(3, 40, "Cine", 1)], ...extra,
  };
  await page.route("**/api/**", (r) => {
    const ruta = new URL(r.request().url()).pathname.replace("/api/", "");
    if (ruta === "events") return r.fulfill({ status: 200, contentType: "text/event-stream", body: "" });
    if (r.request().method() !== "GET" && ruta !== "importaciones") enviados.push([r.request().method(), ruta, r.request().postDataJSON()]);
    return r.fulfill({ json: datos[ruta] ?? {} });
  });
  return enviados;
}

test("billeteras: saldo, recarga y tarjeta vinculada", async ({ page }) => {
  const enviados = await preparar(page);
  await page.goto("/tarjetas?tarjeta=2");
  const saldo = page.getByRole("region", { name: "Saldo de la billetera" });
  await expect(saldo).toContainText("S/ 174.50");
  for (const [ancho, alto] of [[390, 844], [768, 1024], [1280, 800], [1912, 920]]) {
    await page.setViewportSize({ width: ancho, height: alto });
    await page.waitForTimeout(500);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), `${ancho}`).toBeLessThanOrEqual(0);
    await page.screenshot({ path: `test-results/billetera-${ancho}.png`, fullPage: true });
  }
  await saldo.getByRole("button", { name: "Agregar saldo" }).click();
  await saldo.getByLabel("¿Cuánto recargó o recibió?").fill("30");
  await saldo.getByRole("button", { name: "Agregar", exact: true }).click();
  await expect(page.getByText("Saldo agregado")).toBeVisible();
  expect(enviados).toEqual([["POST", "tarjetas/2/recargar", { Monto: 30 }]]);

  await page.goto("/tarjetas?tarjeta=3");
  await expect(saldo).toContainText("Interbank •• 0937");
  await page.screenshot({ path: "test-results/billetera-vinculada.png" });
  await page.goto("/tarjetas?tarjeta=4");
  await expect(saldo).toContainText("Saldo sin anotar");

  // Lo pagado con Plin tambien se debe en la tarjeta de donde sale
  await page.goto("/tarjetas?tarjeta=1");
  await expect(page.getByRole("region", { name: /^(Consumo|Línea) de la tarjeta$/ })).toContainText("100.00");
  await expect(page.getByRole("region", { name: "Movimientos de la tarjeta" })).toContainText("Mercado");
});

test("billeteras: se agregan y editan sin pedir numeros", async ({ page }) => {
  const enviados = await preparar(page, { tarjetas: [...TARJETAS, { ...base, Id: 6, Banco: "BCP", Alias: "CUENTA SUELDO", Tipo: "D", Ultimos4: "4321", Marca: "VISA" }] });
  await page.goto("/tarjetas?tarjeta=2");
  const ventana = page.getByRole("dialog");
  await page.getByRole("button", { name: "Agregar billetera" }).click();
  await ventana.getByLabel("Billetera", { exact: true }).click();
  await page.screenshot({ path: "test-results/billetera-lista.png" });
  await page.getByRole("option", { name: "Plin" }).click();
  await expect(ventana.getByRole("radio")).toHaveCount(2); // su saldo y la de debito: nunca una de credito
  await ventana.getByRole("radio", { name: /4321/ }).check();
  await expect(ventana.getByLabel(/Saldo de hoy/)).toBeHidden();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(400);
  await page.screenshot({ path: "test-results/billetera-form-390.png" });
  await ventana.getByRole("button", { name: "Agregar", exact: true }).click();
  await expect(page.getByText("Billetera agregada")).toBeVisible();

  // Se escribe el saldo de hoy y se guarda lo puesto en total: 100 + 25.50 ya gastados
  await page.setViewportSize({ width: 1280, height: 800 }); // en celular la barra de abajo tapa el boton si no se desplaza
  await page.getByRole("button", { name: /^Editar/ }).first().click();
  await expect(ventana.getByLabel(/Saldo de hoy/)).toHaveValue("174.5");
  await ventana.getByLabel(/Saldo de hoy/).fill("100");
  await ventana.getByRole("button", { name: "Guardar" }).click();
  await expect(page.getByText("Billetera actualizada")).toBeVisible();
  expect(enviados).toEqual([
    ["POST", "tarjetas", { Banco: "Plin", Alias: "PLIN", Tipo: "B", Moneda: "PEN", VinculadaId: 6 }],
    ["PUT", "tarjetas/2", { Banco: "Yape", Alias: "YAPE", Tipo: "B", Moneda: "PEN", Fondos: 125.5 }],
  ]);
});

test("billeteras: se eligen al registrar un gasto y salen en Reportes e Inicio", async ({ page }) => {
  await preparar(page);
  await page.goto("/transacciones");
  await page.getByRole("button", { name: "Nueva transacción" }).click();
  await page.getByRole("dialog").getByLabel("Pagado con").click();
  await expect(page.getByRole("option", { name: "Yape · Billetera" })).toBeVisible();
  await expect(page.getByRole("option", { name: "Sip · PERSONAL · Billetera" })).toBeVisible();
  await page.screenshot({ path: "test-results/billetera-pagado-con.png" });
  for (const [ruta, ancho] of [["/reportes", 1280], ["/", 1280], ["/reportes", 390], ["/", 390]] as const) {
    await page.setViewportSize({ width: ancho, height: 900 });
    await page.goto(ruta);
    await expect(page.getByText(ruta === "/" ? "¿Cuándo pago?" : "Yape").first()).toBeVisible();
    await page.waitForTimeout(900);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    await page.screenshot({ path: `test-results/billetera-${ruta === "/" ? "inicio" : "reportes"}-${ancho}.png`, fullPage: true });
  }
});

test("importar Yape: lo recibido sale como ingreso y se puede cambiar a devolucion", async ({ page }) => {
  const otros = { Id: 4, Nombre: "Otros ingresos", Tipo: "I", Icono: null, Color: "#8B5CF6" };
  const otrosGastos = { Id: 12, Nombre: "Otros gastos", Tipo: "G", Icono: null, Color: "#6B7280" };
  const extra: Record<string, unknown> = { tarjetas: [billetera(2, "Yape", { Fondos: 100 })], categorias: [comida, otros, otrosGastos], transacciones: [] };
  const enviados = await preparar(page, extra);
  const [anio, mes, d] = hoy.split("-");
  const t = (value: string) => ({ value });
  const fila = (tipo: string, de: string, a: string, value: number) => [t(tipo), t(de), t(a), { value, type: Number }, null, t(`${d}/${mes}/${anio} 13:10:00`)];
  const buffer = await escribir([
    ["Tipo de Transacción", "Origen", "Destino", "Monto", "Mensaje", "Fecha de operación"].map(t),
    fila("PAGASTE", "Usuario Demo", "Restaurante Sol", 60), fila("TE PAGÓ", "Ana Rui*", "Usuario Demo", 40), fila("TE PAGÓ", "Luis Paz*", "Usuario Demo", 500),
  ]).toBuffer();
  const archivo = { name: "yape.xlsx", mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", buffer };
  const dialogo = page.getByRole("dialog");
  const abrir = async () => {
    await page.goto("/tarjetas?tarjeta=2");
    await page.getByRole("button", { name: "Importar estado de cuenta" }).click();
    await dialogo.getByLabel("Elegir archivo PDF o Excel").setInputFiles(archivo);
  };
  await abrir();
  await expect(dialogo.getByText("en 3 de 3")).toBeVisible(); // sin tocar nada, todo queda listo
  await expect(dialogo.getByText(/Gastos S\/\s60\.00.*Ingresos S\/\s540\.00/)).toBeVisible();
  await dialogo.getByRole("button", { name: "Ver solo lo recibido" }).click();
  await expect(dialogo.getByRole("listitem")).toHaveCount(2);
  await dialogo.getByLabel("Categoría de TE PAGO ANA RUI").selectOption({ label: "Me devolvieron" });
  await expect(dialogo.getByText(/Ingresos S\/\s500\.00.*Le devolvieron S\/\s40\.00/)).toBeVisible();
  await dialogo.getByRole("button", { name: "Ver todo" }).click();
  for (const ancho of [1280, 320]) {
    await page.setViewportSize({ width: ancho, height: 800 });
    await page.waitForTimeout(400);
    expect(await dialogo.evaluate((x) => x.scrollWidth - x.clientWidth)).toBeLessThanOrEqual(0);
    await page.screenshot({ path: `test-results/yape-recibido-${ancho}.png` });
  }
  await dialogo.getByRole("button", { name: "Registrar", exact: true }).click();
  await expect(dialogo).toBeHidden();
  const Movimientos = [
    { CategoriaId: 2, Monto: 60, Fecha: hoy, Descripcion: "RESTAURANTE SOL", Hora: "13:10" }, { CategoriaId: 12, Monto: -40, Fecha: hoy, Descripcion: "TE PAGO ANA RUI", Hora: "13:10" }, { CategoriaId: 4, Monto: 500, Fecha: hoy, Descripcion: "TE PAGO LUIS PAZ", Hora: "13:10" },
  ];
  expect(enviados).toEqual([["POST", "transacciones/importar", { TarjetaId: 2, Movimientos }]]);

  // Lo guardado sin hora la toma al subir el mismo reporte, sin registrarse otra vez
  const horas: unknown[] = [];
  extra.transacciones = Movimientos.map(({ Hora: _h, ...m }, i) => ({ ...m, Id: i + 1, UsuarioId: 1, TarjetaId: 2, Fecha: `${hoy}T00:00:00.000Z`, categoria: [comida, otros, otrosGastos].find((c) => c.Id === m.CategoriaId) }));
  await page.unrouteAll();
  await preparar(page, extra);
  await page.route("**/api/transacciones/horas", (r) => { horas.push(r.request().postDataJSON()); return r.fulfill({ json: { anotadas: 3 } }); });
  await abrir();
  await expect(page.getByText("Hora agregada a 3 movimientos")).toBeVisible();
  await expect(dialogo.getByText("en 0 de 3")).toBeVisible();
  expect((horas[0] as { Horas: { Id: number; Hora: string }[] }).Horas.sort((a, b) => a.Id - b.Id)).toEqual([1, 2, 3].map((Id) => ({ Id, Hora: "13:10" })));

  // Ya guardado: se reconoce al subirlo otra vez, y la devolucion resta de los gastos
  const cats = [comida, otros, otrosGastos];
  extra.transacciones = Movimientos.map((m, i) => ({ ...m, Id: i + 1, UsuarioId: 1, TarjetaId: 2, Fecha: `${hoy}T00:00:00.000Z`, categoria: cats.find((c) => c.Id === m.CategoriaId) }));
  await page.unrouteAll();
  await preparar(page, extra);
  await page.setViewportSize({ width: 1440, height: 900 });
  await abrir();
  await expect(dialogo.getByText("en 0 de 3")).toBeVisible();
  await page.goto("/transacciones");
  await expect(page.getByRole("region", { name: "Este mes" }).or(page.getByRole("region", { name: "Plan del mes" }))).toContainText(/Ingresos.*S\/\s500\.00.*Gastos.*S\/\s20\.00/);
  const devuelto = page.getByRole("row").filter({ hasText: "ANA RUI" });
  await expect(devuelto).toContainText("1:10 p. m.");
  await expect(devuelto).toContainText(/Devolución.*\+S\/\s40\.00/);
  await page.screenshot({ path: "test-results/devolucion-lista.png" });
  await devuelto.getByRole("button", { name: /Editar/ }).click();
  await expect(dialogo.getByLabel("Monto")).toHaveValue("40");
  await expect(dialogo.getByLabel(/Me devolvieron este dinero/)).toBeChecked();
});

test("importar: el Excel de Yape y el estado de la cuenta no cuentan dos veces el mismo gasto", async ({ page }) => {
  const debito = { ...base, Id: 6, Banco: "BCP", Alias: "DIARIA", Tipo: "D", Ultimos4: "1234" };
  const tarjetas = [debito, billetera(2, "Yape", { VinculadaId: 6 }), billetera(4, "Bim", { Fondos: 50 })];
  const enviados = await preparar(page, { tarjetas, transacciones: [gasto(1, 25.5, "Almuerzo", 2)] });
  const [anio, mes, d] = hoy.split("-");
  const fecha = `${d}/${mes}/${anio}`;
  const dialogo = page.getByRole("dialog");
  const fila = (texto: string) => dialogo.getByRole("listitem").filter({ hasText: texto });

  await page.goto("/tarjetas?tarjeta=2");
  await page.getByRole("button", { name: "Importar estado de cuenta" }).click();
  await expect(dialogo.getByText(/ícono del sobre/)).toBeVisible();
  await page.screenshot({ path: "test-results/billetera-importar.png" });
  const t = (value: string) => ({ value });
  const excel = await escribir([
    ["Tipo de Transacción", "Origen", "Destino", "Monto", "Mensaje", "Fecha de operación"].map(t),
    [t("PAGASTE"), t("Usuario Demo"), t("Fonda Rosa"), { value: 25.5, type: Number }, null, t(`${fecha} 13:10:00`)],
    [t("PAGASTE"), t("Usuario Demo"), t("Taxi Luis"), { value: 12, type: Number }, null, t(`${fecha} 18:00:00`)],
    [t("TE PAGÓ"), t("Ana Ruiz"), t("Usuario Demo"), { value: 30, type: Number }, null, t(`${fecha} 19:00:00`)],
  ]).toBuffer();
  await dialogo.getByLabel("Elegir archivo PDF o Excel").setInputFiles({ name: "yape.xlsx", mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", buffer: excel });
  await dialogo.getByRole("button", { name: /^Mostrar todo/ }).click();
  await expect(fila("FONDA ROSA")).toContainText("Ya registrado");
  await expect(fila("ANA RUIZ")).toContainText("Dinero recibido");
  await expect(dialogo.getByText("en 1 de 3")).toBeVisible();
  await page.waitForTimeout(300);
  await page.screenshot({ path: "test-results/billetera-excel.png" });
  await dialogo.getByLabel("Categoría de TAXI LUIS").selectOption("2");
  await dialogo.getByRole("button", { name: "Registrar gastos" }).click();
  await expect(dialogo).toBeHidden();

  await page.goto("/tarjetas?tarjeta=6");
  await page.getByRole("button", { name: "Importar estado de cuenta" }).click();
  await dialogo.getByLabel("Elegir archivo PDF o Excel").setInputFiles({ name: "bcp.csv", mimeType: "text/csv", buffer: Buffer.from([
    "Fecha,Descripción,Monto", `${fecha},YAPE FONDA ROSA,-25.50`, `${fecha},YAPE BODEGA SOL,-9.00`, `${fecha},RECARGA BIM,-50.00`, `${fecha},WONG LIMA,-31.00`, `${fecha},SUELDO,"1,500.00"`,
  ].join("\n")) });
  await dialogo.getByRole("button", { name: /^Mostrar todo/ }).click();
  await expect(fila("FONDA ROSA")).toContainText("Ya registrado con Yape");
  await expect(fila("BODEGA SOL")).toContainText("Pagado con Yape");
  await expect(fila("RECARGA BIM")).toContainText("no es un gasto");
  await expect(dialogo.getByText("en 2 de 5")).toBeVisible();
  await page.waitForTimeout(300);
  await page.screenshot({ path: "test-results/billetera-debito.png" });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(400);
  await page.screenshot({ path: "test-results/billetera-debito-390.png" });
  for (const n of ["YAPE BODEGA SOL", "WONG LIMA"]) await dialogo.getByLabel(`Categoría de ${n}`).selectOption("2");
  await dialogo.getByRole("button", { name: "Registrar gastos" }).click();
  await expect(dialogo).toBeHidden();
  expect(enviados).toEqual([
    ["POST", "transacciones/horas", { Horas: [{ Id: 1, Hora: "13:10" }] }],
    ["POST", "transacciones/importar", { TarjetaId: 2, Movimientos: [{ CategoriaId: 2, Monto: 12, Fecha: hoy, Descripcion: "TAXI LUIS", Hora: "18:00" }] }],
    ["POST", "transacciones/importar", { TarjetaId: 6, Movimientos: [
      { CategoriaId: 2, Monto: 9, Fecha: hoy, Descripcion: "YAPE BODEGA SOL", TarjetaId: 2 }, { CategoriaId: 2, Monto: 31, Fecha: hoy, Descripcion: "WONG LIMA" }] }],
  ]);
});

test("importar: un PDF del banco con varios meses se revisa por estado", async ({ page, context }) => {
  const debito = { ...base, Id: 6, Banco: "BCP", Alias: "AHORROS", Tipo: "D", Ultimos4: "1234" };
  const tarjetas: object[] = [debito, billetera(2, "Yape", { VinculadaId: 6 })];
  const enviados = await preparar(page, { tarjetas, transacciones: [] });
  const hoja = await context.newPage();
  const celda = (x: number, y: number, t: string) => `<span style="position:absolute;right:${700 - x}px;top:${y}px;white-space:pre">${t}</span>`;
  const estado = (rango: string, filas: [string, string, string, string][], cargos: string, abonos: string) => `<div style="position:relative;height:900px;width:700px;break-after:page;font:12px monospace">
    ${celda(200, 10, "Estado de Cuenta de Ahorros")}${celda(200, 30, "PEREZ ROJAS ANA MARIA")}${celda(650, 50, `DEL ${rango}`)}
    ${celda(300, 80, "DESCRIPCION")}${celda(480, 80, "CARGOS / DEBE")}${celda(650, 80, "ABONOS / HABER")}
    ${filas.map(([f, d, c, a], i) => celda(80, 110 + i * 20, f) + celda(300, 110 + i * 20, d) + (c ? celda(480, 110 + i * 20, c) : "") + (a ? celda(650, 110 + i * 20, a) : "")).join("")}
    ${celda(300, 400, "TOTAL MOVIMIENTO")}${celda(480, 400, cargos)}${celda(650, 400, abonos)}</div>`;
  await hoja.setContent(estado("01/03/25 AL 31/03/25", [["05MAR", "Pago YAPE a 191001", "12.00", ""], ["06MAR", "PLIN-ANA MARIA PER", "40.00", ""], ["07MAR", "Pago YAPE de 19102", "", "25.00"]], "52.00", "25.00")
    + estado("01/02/25 AL 28/02/25", [["03FEB", "BODEGA LUNA", "8.00", ""], ["04FEB", "PAG.T.PROP.VISA.BM", "90.00", ""]], "98.00", "0.00"));
  const pdf = await hoja.pdf({ width: "760px", height: "960px" });
  await hoja.close();

  const dialogo = page.getByRole("dialog");
  const fila = (texto: string) => dialogo.getByRole("listitem").filter({ hasText: texto });
  const subir = async () => {
    await page.goto("/tarjetas?tarjeta=6");
    await page.getByRole("button", { name: "Importar estado de cuenta" }).click();
    await dialogo.getByLabel("Elegir archivo PDF o Excel").setInputFiles({ name: "ahorros.pdf", mimeType: "application/pdf", buffer: pdf });
  };
  // Un Plin a su nombre es un gasto si el otro banco no esta en la app
  await subir();
  await expect(dialogo.getByText("en 3 de 5, sumando los 2 estados")).toBeVisible();
  await expect(fila("PLIN-ANA MARIA PER")).not.toContainText("no es un gasto");
  tarjetas.push({ ...debito, Id: 7, Banco: "Interbank", Alias: "OTRA", Ultimos4: "5678" });
  await subir();
  await expect(dialogo.getByText("coincide con los totales del banco en los 2 estados")).toBeVisible();
  await expect(fila("YAPE A 191001")).toContainText("Pagado con Yape");
  await expect(fila("PLIN-ANA MARIA PER")).toContainText("Entre sus cuentas: no es un gasto");
  await expect(fila("BODEGA LUNA")).toHaveCount(0);
  await expect(dialogo.getByText("en 2 de 5, sumando los 2 estados")).toBeVisible();
  await page.waitForTimeout(300);
  await page.screenshot({ path: "test-results/importar-varios.png" });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(400);
  await page.screenshot({ path: "test-results/importar-varios-390.png" });
  await dialogo.getByLabel(/^Categoría de PAGO YAPE A/).selectOption("2");
  await dialogo.getByLabel("Estado de cuenta que está viendo").selectOption("2025-02-28");
  await dialogo.getByRole("button", { name: /^Mostrar todo/ }).click();
  await expect(fila("PAG.T.PROP.VISA.BM")).toContainText("Pago de tarjeta");
  await dialogo.getByRole("button", { name: "No registrar este estado" }).click();
  await expect(dialogo.getByText("en 1 de 5")).toBeVisible();
  await dialogo.getByRole("button", { name: "Incluir este estado" }).click();
  await dialogo.getByRole("button", { name: "No registrar este estado" }).click();
  await dialogo.getByRole("button", { name: "Registrar gastos" }).click();
  await expect(dialogo).toBeHidden();
  expect(enviados).toEqual([["POST", "transacciones/importar", { TarjetaId: 6, Movimientos: [{ CategoriaId: 2, Monto: 12, Fecha: "2025-03-05", Descripcion: "PAGO YAPE A 191001", TarjetaId: 2 }] }]]);
});

test("agregar tarjeta: se arma en vivo con el banco, el alias y los 4 digitos", async ({ page }) => {
  await preparar(page);
  await page.goto("/tarjetas");
  await page.getByRole("button", { name: "Agregar tarjeta" }).click();
  const ventana = page.getByRole("dialog");
  await expect(ventana).toContainText("Escoja su banco y aquí verá su tarjeta");
  await ventana.getByLabel("Banco").click();
  await page.getByRole("option", { name: "BCP", exact: true }).click();
  const vista = ventana.getByRole("img", { name: /^Así se verá/ });
  await expect(vista).toBeVisible();
  await ventana.getByLabel("Alias").click();
  await page.getByRole("option", { name: /light/i }).first().click();
  await expect(vista).toContainText(/light/i);
  await ventana.getByLabel("Últimos 4 dígitos").pressSequentially("4a3");
  await expect(vista).toContainText("•••• 43••");
  await ventana.getByLabel("Últimos 4 dígitos").pressSequentially("21");
  await expect(vista).toContainText("•••• 4321");
  for (const [ancho, alto] of [[320, 640], [375, 812], [1280, 800]]) {
    await page.setViewportSize({ width: ancho, height: alto });
    await page.waitForTimeout(350);
    expect(await ventana.evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(0);
    await page.screenshot({ path: `test-results/tarjeta-viva-${ancho}.png` });
  }
});

test("desde la billetera se agrega la de debito y se vuelve con ella elegida", async ({ page }) => {
  const debito = { ...base, Id: 6, Banco: "BCP", Alias: "CLASICA", Tipo: "D", Ultimos4: "4321", Marca: "VISA" };
  const nueva = { ...base, Id: 7, Banco: "BCP", Alias: "DIGITAL", Tipo: "D", Ultimos4: "8765" };
  let lista: object[] = [...TARJETAS, debito, billetera(8, "Yape", { Alias: "CASA", VinculadaId: 6 })];
  await preparar(page);
  await page.route("**/api/tarjetas", (r) => {
    if (r.request().method() === "GET") return r.fulfill({ json: lista });
    expect(r.request().postDataJSON()).toMatchObject({ Tipo: "D", Ultimos4: "8765" });
    lista = [...lista, nueva];
    return r.fulfill({ status: 201, json: nueva });
  });
  await page.goto("/tarjetas?tarjeta=2");
  const ventana = page.getByRole("dialog");
  await page.getByRole("button", { name: "Agregar billetera" }).click();
  await ventana.getByLabel("Billetera", { exact: true }).fill("Plin");
  await expect(ventana.getByText("En uso con Yape")).toBeVisible();
  await expect(ventana.getByRole("radio", { name: /4321/ })).toBeDisabled(); // se ve, pero no se elige
  await page.setViewportSize({ width: 375, height: 812 });
  await page.waitForTimeout(350);
  await page.screenshot({ path: "test-results/billetera-debito-375.png" });
  await ventana.getByRole("button", { name: "Agregar tarjeta de débito" }).click();
  await expect(ventana.getByLabel("Tipo")).toHaveValue("D");
  await ventana.getByLabel("Banco").fill("BCP");
  await ventana.getByLabel("Alias").fill("Digital");
  await ventana.getByLabel("Últimos 4 dígitos").fill("8765");
  await ventana.getByRole("button", { name: "Agregar tarjeta", exact: true }).click();
  await expect(ventana.getByRole("heading", { name: "Agregar billetera" })).toBeVisible();
  await expect(ventana.getByLabel("Billetera", { exact: true })).toHaveValue("Plin"); // no se pierde lo escrito
  await expect(ventana.getByRole("radio", { name: /8765/ })).toBeChecked();
  // Cancelar la tarjeta tambien vuelve
  await ventana.getByRole("button", { name: "Agregar tarjeta de débito" }).click();
  await ventana.getByRole("button", { name: "Cancelar" }).click();
  await expect(ventana.getByLabel("Billetera", { exact: true })).toHaveValue("Plin");
});

test("importar: dice donde deja de cuadrar el saldo y si el archivo es de otro banco", async ({ page }) => {
  const enviados = await preparar(page, { tarjetas: [{ ...base, Id: 1, Banco: "Interbank", Alias: "AHORROS", Tipo: "D", Ultimos4: "0937", Marca: "VISA" }] });
  const lecturas: unknown[] = [];
  page.on("request", (r) => { if (r.method() === "POST" && r.url().endsWith("/importaciones")) lecturas.push(r.postDataJSON()); });
  await page.goto("/tarjetas?tarjeta=1");
  await page.getByRole("button", { name: "Importar estado de cuenta" }).click();
  const dialogo = page.getByRole("dialog");
  const subir = (filas: string[]) => dialogo.getByLabel("Elegir archivo PDF o Excel").setInputFiles({ name: "cuenta.csv", mimeType: "text/csv", buffer: Buffer.from(filas.join("\n")) });
  await subir(["Movimientos BBVA", "Fecha,Descripcion,Cargo,Abono,Saldo", "02/12/2026,SALDO INICIAL,,,100.00", "03/12/2026,BODEGA LUNA,10.00,,90.00", "05/12/2026,TIENDA SOL,5.00,,70.00"]);
  await expect(dialogo.getByText(/El saldo deja de cuadrar.*TIENDA SOL/)).toBeVisible();
  await expect(dialogo.getByText("El archivo es de BBVA. Se registrará en:")).toBeVisible();
  for (const [ancho, alto] of [[375, 812], [1280, 800]]) {
    await page.setViewportSize({ width: ancho, height: alto });
    await page.waitForTimeout(250);
    await page.screenshot({ path: `test-results/saldo-no-cuadra-${ancho}.png` });
  }
  expect(lecturas).toEqual([{ Tipo: "ESTADO", Banco: "BBVA", Motivo: "BANCO", Leidos: 2, Formato: "EXCEL" }]);
  expect(enviados).toEqual([]);
});

test("importar una cuenta guarda el saldo que dice el banco", async ({ page }) => {
  await preparar(page, { tarjetas: [{ ...base, Id: 1, Banco: "Interbank", Alias: "AHORROS", Tipo: "D", Ultimos4: "0937", Marca: "VISA" }], "estados-tarjeta": { Disponible: true, Tarjetas: { 1: { cierres: [{ hasta: "2026-11-30", total: 100 }], pagos: [] } } } });
  const guardados: unknown[] = [];
  page.on("request", (r) => { if (r.method() === "PUT" && r.url().endsWith("/estados-tarjeta/1")) guardados.push(r.postDataJSON()); });
  await page.goto("/tarjetas?tarjeta=1");
  await page.getByRole("button", { name: "Importar estado de cuenta" }).click();
  const dialogo = page.getByRole("dialog");
  await dialogo.getByLabel("Elegir archivo PDF o Excel").setInputFiles({ name: "cuenta.csv", mimeType: "text/csv", buffer: Buffer.from(["Interbank movimientos", "Fecha,Descripcion,Cargo,Abono,Saldo", "01/12/2026,SALDO INICIAL,,,100.00", "03/12/2026,BODEGA LUNA,10.00,,90.00", "05/12/2026,TIENDA SOL,5.00,,85.00"].join("\n")) });
  await dialogo.getByLabel("Categoría de TIENDA SOL").selectOption("2");
  await dialogo.getByRole("button", { name: /^Registrar/ }).click();
  await expect.poll(() => guardados).toEqual([{ cierres: [{ hasta: "2026-11-30", total: 100 }, { hasta: "2026-12-05", total: 85 }], pagos: [] }]);
});
