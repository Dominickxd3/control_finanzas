/* Pantallas con la API simulada: no toca la base de datos. */
import { expect, test, type Page } from "@playwright/test";
import { elegirMes, elegirTarjeta } from "./elegir";
import { pdf } from "./pdf";

const hoy = new Date().toLocaleDateString("sv-SE"); // AAAA-MM-DD en hora local
const cat = (Id: number, Nombre: string, Tipo: string, Color: string) => ({ Id, Nombre, Tipo, Icono: null, Color });
const sueldo = cat(1, "Sueldo", "I", "#16734b");
const comida = cat(2, "Alimentacion", "G", "#1e3a8a");
const casa = cat(3, "Vivienda", "G", "#2457d6");
const tx = (Id: number, c: typeof sueldo, Monto: number, Descripcion: string) => ({
  Id, UsuarioId: 1, CategoriaId: c.Id, Monto, Fecha: `${hoy}T00:00:00.000Z`, Descripcion, categoria: c,
});

const DATOS: Record<string, unknown> = {
  transacciones: [tx(1, sueldo, 4500, "Sueldo"), tx(2, casa, 1200, "Alquiler"), tx(3, comida, 386.4, "Mercado")],
  categorias: [sueldo, comida, casa],
  boletas: [], "importaciones/plantillas": [],
  "metas-ahorro": [{ Id: 1, Nombre: "Laptop", MontoObjetivo: 4000, MontoActual: 1500, FechaLimite: null, Progreso: 37.5 }],
  tarjetas: [
    { Id: 1, Banco: "BBVA", Alias: "Azul", Tipo: "D", Ultimos4: "4821", Marca: "MASTERCARD", Moneda: "PEN", LineaCredito: null, DiaCorte: null, DiaPago: null },
    { Id: 4, Banco: "Scotiabank", Alias: "Viajes", Tipo: "C", Ultimos4: "3005", Marca: "AMEX", Moneda: "USD", LineaCredito: 3000, DiaCorte: 12, DiaPago: 7 },
    { Id: 3, Banco: "BCP", Alias: "BCP LATAM PASS GOLD", Tipo: "C", Ultimos4: "5520", Marca: "VISA", Moneda: "PEN", LineaCredito: 5000, DiaCorte: 15, DiaPago: 9 },
    { Id: 2, Banco: "Interbank", Alias: "Compras", Tipo: "C", Ultimos4: "0937", Marca: "VISA", Moneda: "PEN", LineaCredito: 8000, DiaCorte: 10, DiaPago: 5 },
  ],
};

/** El servidor guarda y quita los pagos que se anotan */
async function conPagos(page: Page) {
  const Pagos: Record<string, unknown>[] = [];
  await page.route("**/api/buzon**", (r) => r.fulfill({ json: { Disponible: false, Direccion: null, Enlace: null, UltimaLectura: null, Error: null, SinLeer: [], Movimientos: [], Pagos } }));
  await page.route("**/api/buzon/pagos**", (r) => {
    if (r.request().method() === "POST") {
      const pago = r.request().postDataJSON();
      const previo = !pago.Otro && Pagos.find((p) => p.TarjetaId === pago.TarjetaId && p.Monto === pago.Monto);
      if (previo) return r.fulfill({ json: { mensaje: "Ya estaba", Repetido: { Fecha: previo.Fecha, DelBanco: true } } });
      Pagos.push({ Id: Pagos.length + 1, ...pago });
    } else Pagos.splice(Pagos.findIndex((p) => String(p.Id) === r.request().url().split("/").pop()), 1);
    return r.fulfill({ json: { mensaje: "Listo" } });
  });
  return Pagos;
}

async function conSesion(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem("cf_token", "prueba");
    localStorage.setItem("cf_user", JSON.stringify({ id: 1, nombre: "Usuario Demo", email: "demo@ejemplo.test" }));
  });
  await page.route("**/api/**", (route) => {
    const recurso = new URL(route.request().url()).pathname.split("/")[2];
    if (recurso === "events") return route.fulfill({ status: 200, contentType: "text/event-stream", body: "" });
    if (route.request().url().endsWith("/auth/sesiones")) return route.fulfill({ json: [] });
    return route.fulfill({ json: DATOS[new URL(route.request().url()).pathname.replace("/api/", "")] ?? DATOS[recurso] ?? {} });
  });
}

/** En escritorio, desde el menu del usuario; en movil, desde el encabezado. */
async function oscurecer(page: Page) {
  const menu = page.getByRole("button", { name: /^Menú de/ }).filter({ visible: true });
  await expect(menu.or(page.getByRole("button", { name: "Modo oscuro" }).filter({ visible: true })).first()).toBeVisible();
  if (!(await menu.count())) return page.getByRole("button", { name: "Modo oscuro" }).filter({ visible: true }).click();
  await menu.click();
  await page.getByRole("menuitem", { name: "Modo oscuro" }).click();
}

test("sin sesion redirige a login", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/login$/);
});

for (const [nombre, ancho, alto] of [["escritorio", 1920, 945], ["movil", 390, 844]] as const) {
  test(`panel y tarjetas en ${nombre}`, async ({ page }) => {
    const errores: string[] = [];
    page.on("pageerror", (e) => errores.push(e.message));
    page.on("console", (m) => m.type() === "error" && errores.push(m.text()));
    await page.setViewportSize({ width: ancho, height: alto });
    await conSesion(page);
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "Resumen financiero" })).toBeVisible();
    await expect(page.getByText("S/ 2,913.60").first()).toBeVisible();
    await expect(page.locator("[_echarts_instance_] svg")).toHaveCount(2);
    await page.waitForTimeout(800);
    await page.screenshot({ path: `test-results/panel-${nombre}.png`, fullPage: nombre === "escritorio" });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.goto("/tarjetas");
    await expect(page.getByText("•••• 0937")).toBeVisible();
    await page.waitForTimeout(500);
    await page.screenshot({ path: `test-results/tarjetas-${nombre}.png` });
    expect(errores).toEqual([]);
  });
}

test("resto de pantallas y alta de una tarjeta", async ({ page }) => {
  const errores: string[] = [];
  page.on("pageerror", (e) => errores.push(e.message));
  page.on("console", (m) => m.type() === "error" && errores.push(m.text()));
  await conSesion(page);
  await page.goto("/transacciones");
  await expect(page.getByText("Alquiler")).toBeVisible();
  await page.goto("/ahorros");
  await expect(page.getByText("Laptop")).toBeVisible();
  await page.goto("/perfil");
  await expect(page.getByRole("heading", { name: "Mi perfil" })).toBeVisible();
  await page.goto("/tarjetas");
  await page.getByRole("button", { name: "Agregar tarjeta" }).click();
  await page.getByLabel("Banco").fill("Banco de ejemplo");
  await page.getByLabel("Alias").fill("Viajes");
  await page.getByLabel("Últimos 4 dígitos").fill("1111");
  await page.getByLabel("Marca (opcional)").selectOption("VISA");
  const envio = page.waitForRequest((r) => r.method() === "POST" && r.url().endsWith("/api/tarjetas"));
  await page.getByRole("dialog").getByRole("button", { name: "Agregar tarjeta" }).click();
  expect((await envio).postDataJSON()).toEqual({
    Banco: "Banco de ejemplo", Alias: "VIAJES", Tipo: "C", Ultimos4: "1111", Marca: "VISA", Moneda: "PEN",
  });
  await expect(page.getByText("Listo", { exact: true })).toBeVisible();
  await page.waitForTimeout(400);
  await page.screenshot({ path: "test-results/tarjetas-listo.png" });
  for (const [boton, marca] of [["BCP", "LATAM PASS GOLD"], ["Scotiabank", "AMERICAN EXPRESS"]]) {
    // Se pulsa el encabezado, la parte visible de la pila
    await page.getByRole("button", { name: new RegExp(`^${boton}`) }).click({ position: { x: 40, y: 20 } });
    await expect(page.locator('button[aria-pressed="true"]')).toContainText(marca);
    await page.waitForTimeout(350);
    await page.screenshot({ path: `test-results/marca-${boton}.png` });
  }
  expect(errores).toEqual([]);
});

test("eliminar una tarjeta pide confirmacion propia", async ({ page }) => {
  await conSesion(page);
  const borrados: string[] = [];
  page.on("request", (r) => r.method() === "DELETE" && borrados.push(new URL(r.url()).pathname));
  await page.goto("/tarjetas");
  const eliminar = page.getByRole("button", { name: "Eliminar Compras" });
  const aviso = page.getByRole("alertdialog", { name: "¿Eliminar tarjeta?" });
  await eliminar.click();
  await expect(aviso).toContainText("Interbank · Compras (•••• 0937)");
  await page.waitForTimeout(300);
  await page.screenshot({ path: "test-results/confirmar.png" });
  await aviso.getByRole("button", { name: "Cancelar" }).click();
  await expect(aviso).toBeHidden();
  expect(borrados).toEqual([]);
  await eliminar.click();
  await aviso.getByRole("button", { name: "Eliminar" }).click();
  await expect.poll(() => borrados).toEqual(["/api/tarjetas/2"]);
});

test("editar una tarjeta conserva sus datos y envia los cambios", async ({ page }) => {
  await conSesion(page);
  await page.goto("/tarjetas");
  await page.getByRole("button", { name: "Editar Compras" }).click();
  await expect(page.getByRole("heading", { name: "Editar tarjeta" })).toBeVisible();
  await page.getByLabel("Alias").fill("Compras Platinum");
  await page.getByLabel("Marca (opcional)").selectOption("MASTERCARD");
  await page.screenshot({ path: "test-results/editar.png" });
  const envio = page.waitForRequest((r) => r.method() === "PUT" && r.url().endsWith("/api/tarjetas/2"));
  await page.getByRole("button", { name: "Guardar cambios" }).click();
  expect((await envio).postDataJSON()).toEqual({
    Banco: "Interbank", Alias: "COMPRAS PLATINUM", Tipo: "C", Ultimos4: "0937", Marca: "MASTERCARD",
    Moneda: "PEN", LineaCredito: 8000, DiaCorte: 10, DiaPago: 5,
  });
  await expect(page.getByRole("dialog")).toBeHidden();
  await page.getByRole("button", { name: "Editar Compras" }).click();
  await page.getByRole("button", { name: "Cancelar" }).click();
  await page.getByRole("button", { name: "Agregar tarjeta" }).click();
  await expect(page.getByLabel("Banco")).toHaveValue("");
});

test("menu lateral: se contrae, lo recuerda y cierra la sesion", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await conSesion(page);
  await page.goto("/transacciones");
  const menu = page.getByRole("navigation", { name: "Módulos" });
  await expect(menu.getByRole("link", { name: "Transacciones" })).toHaveCSS("background-color", "rgb(255, 255, 255)");
  await page.waitForTimeout(300);
  await page.screenshot({ path: "test-results/menu-expandido.png" });
  await page.getByRole("button", { name: "Contraer menú" }).click();
  await page.reload();
  await expect(page.getByRole("button", { name: "Expandir menú" })).toBeVisible();
  await menu.getByRole("link", { name: "Wallet" }).hover();
  await expect(page.getByRole("tooltip")).toContainText("Wallet");
  await page.screenshot({ path: "test-results/menu-contraido.png" });
  await page.getByRole("button", { name: "Expandir menú" }).click();
  await page.getByRole("button", { name: "Menú de Usuario Demo" }).click();
  await page.waitForTimeout(300);
  await page.screenshot({ path: "test-results/menu-usuario.png" });
  await page.getByRole("menuitem", { name: "Cerrar sesión" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Sí, salir" }).click();
  await expect(page).toHaveURL(/\/login$/);
});

test("en el celular hay un solo menu, abajo, y «Más» abre lo demas", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await conSesion(page);
  await page.route("**/api/auth/perfil", (r) => r.fulfill({ json: { id: 1, nombre: "Usuario Demo", email: "demo@ejemplo.test", admin: true } }));
  const persona = (Id: number, Estado: string) => ({ Id, Nombre: `Persona ${Id}`, Email: `p${Id}@ejemplo.test`, Estado, EsAdmin: false, Bloqueados: [], FechaCreacion: "2026-12-01" });
  await page.route("**/api/administracion", (r) => r.fulfill({ json: { sesionActual: 10, usuarios: [persona(2, "P"), persona(3, "A")], accesos: [] } }));
  await page.goto("/");
  const barra = page.locator('nav[aria-label="Navegacion principal"]');
  const mas = barra.locator("button");
  const ventana = page.getByRole("dialog", { name: "Más opciones" });
  await expect(page.getByRole("button", { name: /menú/i })).toHaveCount(0);
  await expect(mas).toHaveAccessibleName("Más opciones: 1 por revisar");
  await mas.click();
  await expect(ventana.getByRole("link")).toHaveText([/Mis Boletas/, /Reportes/, /Control de Accesos.*1 por revisar/, /Mi perfil/]);
  await page.waitForTimeout(350);
  await page.screenshot({ path: "test-results/menu-movil.png" });
  const caja = (await ventana.getByRole("link", { name: /Mi perfil/ }).boundingBox())!;
  expect(caja.height).toBeGreaterThanOrEqual(44);
  expect(caja.y + caja.height).toBeLessThanOrEqual((await barra.boundingBox())!.y); // la barra no la tapa
  await mas.click(); // el mismo boton la cierra
  await expect(ventana).toBeHidden();
  await mas.click();
  await ventana.getByRole("link", { name: /Mis Boletas/ }).click();
  await expect(page).toHaveURL(/\/boletas$/);
  await expect(ventana).toBeHidden();
  await mas.click();
  await expect(ventana).toBeVisible();
  await barra.locator('a[href="/ahorros"]').click(); // y la barra sigue sirviendo con la ventana abierta
  await expect(page).toHaveURL(/\/ahorros$/);
  await expect(ventana).toBeHidden();
  await mas.click();
  await page.keyboard.press("Escape");
  await expect(ventana).toBeHidden();
  await expect(mas).toBeFocused();
  await page.setViewportSize({ width: 320, height: 568 });
  await oscurecer(page);
  await mas.click();
  await page.waitForTimeout(350);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  await page.screenshot({ path: "test-results/menu-movil-oscuro.png" });
});

test("todas las pantallas sin desbordes, con textos largos y muchos registros", async ({ page }) => {
  await conSesion(page);
  const largo = "Pago del recibo de mantenimiento del edificio correspondiente al mes anterior";
  await page.route("**/api/transacciones", (r) => r.fulfill({ json: Array.from({ length: 60 }, (_, i) => tx(i + 1, i % 3 ? comida : sueldo, 1234567.89, i % 4 ? largo : "")) }));
  await page.route("**/api/metas-ahorro", (r) => r.fulfill({ json: [40, 100, 5].map((Progreso, i) => ({ Id: i + 1, Nombre: i ? "Laptop" : largo, MontoObjetivo: 4000, MontoActual: 40 * Progreso, FechaLimite: "2027-03-01", Progreso })) }));
  await page.route("**/api/auth/perfil", (r) => r.fulfill({ json: { id: 1, nombre: "Usuario Demo", email: "demo@ejemplo.test" } }));
  for (const ruta of ["transacciones", "ahorros", "tarjetas", "perfil", "reportes"]) {
    await page.goto(`/${ruta}`);
    for (const [ancho, alto] of [[375, 812], [768, 900], [1280, 800], [1600, 900]]) {
      await page.setViewportSize({ width: ancho, height: alto });
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await page.waitForTimeout(350);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), `${ruta} ${ancho}`).toBeLessThanOrEqual(0);
      await page.screenshot({ path: `test-results/gp-${ruta}-${ancho}.png` });
    }
  }
  await oscurecer(page);
  await page.goto("/transacciones");
  await expect(page.getByRole("row")).toHaveCount(61);
  await page.screenshot({ path: "test-results/gp-oscuro.png" });
  await page.mouse.move(800, 500);
  await page.mouse.wheel(0, 1200);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(500);
  expect((await page.getByRole("columnheader", { name: "Fecha" }).boundingBox())!.y).toBeLessThan(2); // encabezado fijo
});

const sesion = { accessToken: "prueba", user: { id: 1, nombre: "Usuario Demo", email: "demo@ejemplo.test" } };

test("inicio de sesion: error, ver contrasena e ingreso", async ({ page }) => {
  let intentos = 0;
  await page.route("**/api/**", (r) => {
    const ruta = new URL(r.request().url()).pathname;
    if (ruta !== "/api/auth/login") return r.fulfill({ json: DATOS[ruta.split("/")[2]] ?? {} });
    return ++intentos === 1
      ? r.fulfill({ status: 401, json: { message: "Correo o contraseña incorrectos" } })
      : r.fulfill({ json: sesion });
  });
  await page.goto("/login");
  await page.getByLabel("Correo").fill("demo@ejemplo.test");
  const clave = page.getByLabel("Contraseña", { exact: true });
  await clave.fill("clave-de-prueba");
  await page.getByRole("button", { name: "Ver contraseña" }).click();
  await expect(clave).toHaveAttribute("type", "text");
  await page.getByRole("button", { name: "Ocultar contraseña" }).click();
  await expect(clave).toHaveAttribute("type", "password");
  await page.getByRole("button", { name: "Ingresar" }).click();
  await expect(page.getByRole("alert")).toContainText("Correo o contraseña incorrectos");
  await page.screenshot({ path: "test-results/acceso-error.png" });
  const envio = page.waitForRequest("**/api/auth/login");
  await page.getByRole("button", { name: "Ingresar" }).click();
  expect((await envio).postDataJSON()).toEqual({ Email: "demo@ejemplo.test", Password: "clave-de-prueba", Equipo: expect.stringMatching(/^[0-9a-f]{32}$/) });
  await expect(page.getByRole("heading", { name: "Resumen financiero" })).toBeVisible();
});

test("registro envia los mismos datos; acceso sin desbordes", async ({ page }) => {
  await page.route("**/api/**", (r) => {
    const ruta = new URL(r.request().url()).pathname;
    return r.fulfill({ json: ruta === "/api/auth/registro" ? { pendiente: true } : (DATOS[ruta.split("/")[2]] ?? {}) });
  });
  for (const ruta of ["login", "registro"]) {
    await page.goto(`/${ruta}`);
    for (const [ancho, alto] of [[320, 568], [375, 812], [1024, 600], [1440, 900]]) {
      await page.setViewportSize({ width: ancho, height: alto });
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), `${ruta} ${ancho}`).toBeLessThanOrEqual(0);
      await page.screenshot({ path: `test-results/acceso-${ruta}-${ancho}.png` });
    }
  }
  await page.getByLabel("Nombre").fill("Usuario Demo");
  await page.getByLabel("Correo").fill("demo@ejemplo.test");
  await page.getByLabel(/^Contraseña/).fill("clave-de-prueba");
  const envio = page.waitForRequest("**/api/auth/registro");
  await page.getByRole("button", { name: "Crear cuenta" }).click();
  expect((await envio).postDataJSON()).toEqual({ Nombre: "Usuario Demo", Email: "demo@ejemplo.test", Password: "clave-de-prueba" });
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole("status").filter({ hasText: "Solicitud recibida" })).toBeVisible();
  await page.screenshot({ path: "test-results/acceso-enviada.png" });
  await page.evaluate(() => { localStorage.clear(); localStorage.setItem("cf_ui", JSON.stringify({ state: { tema: "oscuro" }, version: 0 })); });
  await page.goto("/login");
  await expect(page.locator("html")).toHaveClass(/dark/);
  const ventana = page.locator("main svg g.fill-white");
  await expect(ventana).not.toHaveCSS("fill", "rgb(255, 255, 255)");
  await page.emulateMedia({ colorScheme: "dark" }); // Windows oscuro con la app en claro
  await page.evaluate(() => document.documentElement.classList.remove("dark"));
  await expect(ventana).toHaveCSS("fill", "rgb(255, 255, 255)");
  await page.evaluate(() => document.documentElement.classList.add("dark"));
  await page.screenshot({ path: "test-results/acceso-oscuro.png" });
});

test("iconos por categoria; al eliminar, la fila sale y las demas suben", async ({ page }) => {
  const errores: string[] = [];
  page.on("pageerror", (e) => errores.push(e.message));
  page.on("console", (m) => m.type() === "error" && errores.push(m.text()));
  await conSesion(page);
  let lista = DATOS.transacciones as ReturnType<typeof tx>[];
  await page.route("**/api/transacciones**", (r) => {
    if (r.request().method() === "DELETE") lista = lista.filter((t) => !r.request().url().endsWith(`/${t.Id}`));
    return r.fulfill({ json: lista });
  });
  await page.goto("/transacciones");
  await expect(page.locator("tbody [data-slot=icono-categoria] svg")).toHaveCount(3);
  await page.getByRole("button", { name: "Gastos (2)" }).click();
  await expect(page.locator("tbody tr")).toHaveCount(2);
  await page.getByRole("button", { name: "Eliminar Vivienda" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Eliminar" }).click();
  await expect(page.locator("tbody tr")).toHaveCount(1);
  await expect(page.getByText("Mercado")).toBeVisible();
  await page.getByRole("button", { name: "Nueva transacción" }).click();
  await page.waitForTimeout(400); // termina de abrir
  expect((await page.getByLabel("Categoría").boundingBox())!.width).toBe((await page.getByLabel("Monto").boundingBox())!.width);
  await page.getByLabel("Categoría").click();
  await page.waitForTimeout(300);
  await page.screenshot({ path: "test-results/iconos-formulario.png" });
  await page.getByRole("option", { name: "Alimentacion" }).click();
  await expect(page.getByLabel("Categoría")).toContainText("Alimentacion");
  await page.waitForTimeout(300);
  await page.screenshot({ path: "test-results/iconos-elegida.png" });
  expect(errores).toEqual([]);
});

test("plan del mes: se pide al ingresar, divide Transacciones y se cambia", async ({ page }) => {
  await conSesion(page);
  let plan: Record<string, unknown> = { Ingreso: null, Gasto: null };
  const enviados: unknown[] = [];
  await page.route("**/api/plan-mensual", (r) => {
    if (r.request().method() === "PUT") {
      enviados.push(r.request().postDataJSON());
      const d = r.request().postDataJSON();
      plan = { Gasto: null, Ingreso: d.Sueldo, ...d };
    }
    return r.fulfill({ json: plan });
  });
  await page.goto("/");
  const aviso = page.getByRole("dialog", { name: "Arme su plan del mes" });
  await aviso.getByRole("button", { name: "Ahora no" }).click();
  await expect(aviso).toBeHidden();
  await page.reload();
  await expect(page.getByRole("heading", { name: "Resumen financiero" })).toBeVisible();
  await page.waitForTimeout(400);
  await expect(aviso).toBeHidden(); // no insiste en la misma sesion
  await page.evaluate(() => sessionStorage.clear());
  await page.reload();
  await aviso.getByLabel(/Sueldo mensual/).fill("5000");
  await aviso.getByLabel(/Gasto máximo/).fill("3000");
  await expect(aviso).toContainText("Podría ahorrar S/ 2,000.00 al mes");
  await aviso.getByLabel(/Gasto máximo/).fill("6000");
  await expect(aviso).toContainText("Gastaría S/ 1,000.00 más de lo que recibe");
  await aviso.getByRole("button", { name: "50 %" }).click();
  await expect(aviso.getByLabel(/Gasto máximo/)).toHaveValue("2500");
  await page.setViewportSize({ width: 320, height: 568 });
  await page.waitForTimeout(300);
  expect(await aviso.evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(0);
  await page.screenshot({ path: "test-results/plan-pedir-320.png" });
  await page.setViewportSize({ width: 1280, height: 720 });
  await aviso.getByLabel(/Gasto máximo/).fill("3000");
  await page.waitForTimeout(300);
  await page.screenshot({ path: "test-results/plan-pedir.png" });
  await aviso.getByRole("button", { name: "Guardar" }).click();
  await expect(aviso).toBeHidden();
  const mes = page.getByRole("region", { name: "Plan del mes" });
  await expect(page.getByRole("region", { name: "¿Cuánto me queda este mes?" })).toContainText("S/ 1,413.60");
  await expect(page.getByText("S/ 2,913.60").first()).toBeVisible(); // no altera el disponible
  await page.goto("/transacciones");
  await expect(mes).toContainText("de S/ 5,000.00 que espera recibir");
  await expect(mes).toContainText("de S/ 3,000.00 como máximo");
  await expect(mes).toContainText("S/ 1,413.60");
  for (const [ancho, alto] of [[320, 700], [375, 812], [768, 900], [1280, 800]]) {
    await page.setViewportSize({ width: ancho, height: alto });
    await page.waitForTimeout(700);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), String(ancho)).toBeLessThanOrEqual(0);
    await page.screenshot({ path: `test-results/plan-${ancho}.png` });
  }
  await page.getByRole("button", { name: "Editar plan" }).click();
  await expect(page.getByLabel(/Gasto máximo/)).toHaveValue("3000");
  await page.getByLabel(/Sueldo mensual/).fill("1000");
  await page.getByLabel(/Gasto máximo/).fill("");
  await page.getByRole("button", { name: "Guardar" }).click();
  await expect(mes).toContainText("Se pasó por");
  expect(enviados).toEqual([{ Sueldo: 5000, Descuentos: [], Gasto: 3000 }, { Sueldo: 1000, Descuentos: [] }]);
  await page.goto("/perfil");
  await expect(page.getByText("Recibe S/ 1,000.00 · Gasto máximo S/ 1,000.00")).toBeVisible();
  plan = { Ingreso: 1700, Gasto: 1200 };
  await page.reload();
  await expect(page.getByText("Podría ahorrar S/ 500.00 al mes")).toBeVisible();
  await page.waitForTimeout(500);
  await page.screenshot({ path: "test-results/perfil-plan.png" });
});

test("sueldo con descuentos: calcula el neto y ajusta solo este mes", async ({ page }) => {
  await conSesion(page);
  const afp = { Nombre: "AFP", Monto: 221 };
  let plan: object = { Sueldo: 1700, Descuentos: [], IngresoMes: null, Ingreso: 1700, Gasto: null };
  let enviado: unknown;
  await page.route("**/api/plan-mensual", (r) => {
    if (r.request().method() === "PUT") {
      enviado = r.request().postDataJSON();
      plan = { Sueldo: 1700, Descuentos: [afp], IngresoMes: 1600, Ingreso: 1600, Gasto: 800 };
    }
    return r.fulfill({ json: plan });
  });
  await page.goto("/perfil");
  await page.getByRole("button", { name: "Cambiar", exact: true }).click();
  const d = page.getByRole("dialog");
  await d.getByRole("button", { name: "Agregar AFP" }).click();
  await d.getByLabel("Monto del descuento 1").fill("221");
  await expect(d).toContainText("S/ 1,479.00");
  await d.getByRole("button", { name: "Agregar Otro" }).click();
  await d.getByLabel("Monto del descuento 2").fill("1500");
  await expect(d).toContainText("Los descuentos superan su sueldo");
  await d.getByRole("button", { name: "Quitar descuento" }).click();
  await d.getByLabel(/recibí otro monto/).check();
  await d.getByLabel(/^Recibido en/).fill("1600");
  await d.getByRole("button", { name: "50 %" }).click(); // sobre lo recibido este mes
  await expect(d.getByLabel(/Gasto máximo/)).toHaveValue("800");
  await page.waitForTimeout(300);
  await d.screenshot({ path: "test-results/neto-dialogo.png" });
  await page.setViewportSize({ width: 320, height: 640 });
  expect(await d.evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(0);
  await page.screenshot({ path: "test-results/neto-320.png" });
  await page.setViewportSize({ width: 1280, height: 800 });
  await d.getByRole("button", { name: "Guardar" }).click();
  await expect(d).toBeHidden();
  expect(enviado).toEqual({ Sueldo: 1700, Descuentos: [afp], IngresoMes: 1600, Gasto: 800 });
  await expect(page.getByText("Recibido solo este mes")).toBeVisible();
  await page.waitForTimeout(300);
  await page.screenshot({ path: "test-results/neto-perfil.png" });
});

test("gasto con tarjeta: se registra desde el Wallet y suma a lo usado", async ({ page }) => {
  await conSesion(page);
  let lista = DATOS.transacciones as object[];
  await page.route("**/api/transacciones", (r) => {
    if (r.request().method() !== "POST") return r.fulfill({ json: lista });
    lista = [{ ...tx(9, comida, 400, "Cena"), TarjetaId: r.request().postDataJSON().TarjetaId }, ...lista];
    return r.fulfill({ status: 201, json: lista[0] });
  });
  await page.goto("/tarjetas");
  const consumo = page.getByRole("region", { name: "Línea de la tarjeta" });
  await expect(consumo).toContainText("S/ 0.00");
  await page.getByRole("button", { name: "Registrar gasto con esta tarjeta" }).click();
  await expect(page.getByLabel("Pagado con")).toContainText("Interbank •• 0937");
  await page.getByLabel("Categoría").click();
  await page.getByRole("option", { name: "Sueldo" }).click();
  await expect(page.getByLabel("Pagado con")).toBeHidden(); // un ingreso no se paga con tarjeta
  await page.getByLabel("Categoría").click();
  await page.getByRole("option", { name: "Alimentacion" }).click();
  await page.getByLabel("Monto").fill("400");
  await page.waitForTimeout(300);
  await page.screenshot({ path: "test-results/gasto-tarjeta.png" });
  const envio = page.waitForRequest((r) => r.method() === "POST" && r.url().endsWith("/api/transacciones"));
  await page.getByRole("button", { name: "Guardar" }).click();
  expect((await envio).postDataJSON()).toMatchObject({ Monto: 400, TarjetaId: 2 });
  await expect(page.getByRole("dialog")).toBeHidden();
  await expect(page.getByRole("table").getByText("Interbank •• 0937")).toBeVisible();
  await page.waitForTimeout(400);
  await page.screenshot({ path: "test-results/gasto-lista.png" });
  await page.reload();
  await expect(page.getByText("Cena")).toBeVisible();
  await expect(page.getByRole("dialog")).toBeHidden(); // no se vuelve a abrir solo
  await page.goto("/tarjetas");
  await expect(consumo).toContainText("S/ 400.00");
  await expect(consumo).toContainText(/Le queda para usar\s*S\/.7,600\.00/);
  await expect(consumo).toContainText("5 %");
  await page.waitForTimeout(500);
  await page.screenshot({ path: "test-results/tarjeta-usada.png", fullPage: true });
});

test("por pagar: cada tarjeta dice cuanto pagar, sus cuotas, y avisa en la campana hasta que se paga", async ({ page }) => {
  await page.clock.install({ time: new Date(2027, 0, 5, 10) }); // 7 dias antes del 12
  await conSesion(page);
  await conPagos(page);
  const compra = (Id: number, Fecha: string, Monto: number, Descripcion: string, TarjetaId: number) => ({ ...tx(Id, comida, Monto, Descripcion), Fecha: `${Fecha}T00:00:00.000Z`, TarjetaId });
  const base = (DATOS.tarjetas as object[])[3];
  await page.route("**/api/tarjetas", (r) => r.fulfill({ json: [
    { ...base, Id: 1, Ultimos4: "2468", DiaCorte: 25, DiaPago: 12 }, { ...base, Id: 2, Ultimos4: "1357", DiaCorte: 25, DiaPago: 22 }, { ...base, Id: 3, Ultimos4: "1111", DiaCorte: null, DiaPago: null },
  ] }));
  await page.route("**/api/transacciones", (r) => r.fulfill({ json: [compra(1, "2026-12-19", 191, "UBER", 1), compra(2, "2026-12-27", 15, "WONG", 1), compra(3, "2026-11-13", 80.50, "TIENDA A 05/12", 2)] }));
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");
  const inicio = page.getByRole("region", { name: "¿Cuándo pago?" });
  await expect(page.getByRole("region", { name: "¿Cuánto debo?" })).toContainText("S/ 271.50");
  await expect(inicio.getByRole("listitem")).toHaveCount(2); // sin fechas no hay pago que calcular
  await expect(inicio.getByRole("listitem").first()).toContainText("2468");
  await page.waitForTimeout(500);
  await page.screenshot({ path: "test-results/inicio-pagos.png", fullPage: true });
  await inicio.getByRole("link", { name: /1357/ }).click();
  await expect(page).toHaveURL(/tarjeta=2$/);
  await expect(page.getByRole("heading", { name: "Mis tarjetas" })).toBeVisible();
  await expect(page.locator('button[aria-pressed="true"]')).toContainText("1357");
  await page.goto("/ahorros");
  const campana = page.locator("[data-slot=sidebar-footer]").getByRole("button", { name: /Notificaciones/ });
  await campana.click();
  const aviso = page.getByRole("dialog", { name: "Notificaciones" }).getByRole("link", { name: /Próximos pagos/ });
  await expect(aviso).toContainText("S/ 271.50"); // 191.00 + 80.50
  await expect(aviso).toContainText("•• 1357 · S/ 80.50");
  await aviso.click();
  await expect(page).toHaveURL(/tarjeta=1$/); // abre la que vence primero
  const pago = page.getByRole("region", { name: "Por pagar" });
  const cuotas = page.getByRole("region", { name: "Compras en cuotas" });
  await expect(pago).toContainText("S/ 191.00");
  await expect(pago).toContainText(/12.ene/);
  await expect(pago).toContainText(/Va para el pago del 12 feb\s*S\/.15\.00/);
  await expect(pago).toContainText(/Debe entre todas sus tarjetas\s*S\/.271\.50/);
  const movs = page.getByRole("region", { name: "Movimientos de la tarjeta" });
  await expect(movs.getByRole("listitem")).toHaveCount(2);
  await expect(movs).toContainText("UBER");
  await expect(page.getByRole("region", { name: "Gasto por mes" }).getByRole("listitem")).toHaveCount(2); // sin meses vacios antes de la primera compra
  await expect(cuotas).toBeHidden(); // sin cuotas no aparece
  await page.getByRole("button", { name: /1357/ }).first().click({ position: { x: 60, y: 20 } });
  await expect(cuotas).toContainText("TIENDA A");
  await expect(cuotas).toContainText("Cuota 6 de 12");
  await expect(cuotas).toContainText("Quedan 6 más: S/ 483.00");
  await expect(pago).toContainText("Falta importar el estado");
  for (const [ancho, alto] of [[375, 812], [1280, 800]]) {
    await page.setViewportSize({ width: ancho, height: alto });
    await page.waitForTimeout(400);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    await page.screenshot({ path: `test-results/por-pagar-${ancho}.png`, fullPage: true });
  }
  await page.getByRole("button", { name: /1111/ }).first().click({ position: { x: 60, y: 20 } });
  await expect(pago).toContainText("Complete su día de corte y de pago");
  await page.getByRole("button", { name: /2468/ }).first().click({ position: { x: 60, y: 20 } });
  await pago.getByRole("button", { name: /Ya pagué/ }).click();
  await pago.getByLabel("¿Cuánto pagó?").fill("90.80");
  await pago.getByRole("button", { name: "Guardar" }).click();
  await expect(pago).toContainText("S/ 100.20");
  await page.reload(); // se recuerda
  await expect(pago).toContainText(/Ya pagó\s*-S\/.90\.80/);
  await page.evaluate(() => localStorage.removeItem("cf_actividad")); // pasa una semana: no se prueba aqui el cierre por falta de uso
  await page.clock.setSystemTime(new Date(2027, 0, 12, 10));
  await page.reload();
  await campana.click();
  await expect(page.getByRole("dialog", { name: "Notificaciones" })).toContainText("Su tarjeta vence hoy");
  await page.keyboard.press("Escape");
  await pago.getByRole("button", { name: /Anotar otro pago/ }).click();
  await expect(pago.getByLabel("¿Cuánto pagó?")).toHaveValue("100.20"); // solo lo que falta
  await pago.getByRole("button", { name: "Guardar" }).click();
  await expect(pago).toContainText("Pagada");
  await campana.click();
  await expect(page.getByRole("dialog", { name: "Notificaciones" })).not.toContainText("Su tarjeta vence");
  // Si se equivoco, lo quita
  await page.keyboard.press("Escape");
  await pago.getByRole("button", { name: "Quitar el pago de S/ 90.80" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Quitar" }).click();
  await expect(page.getByText("Pago quitado")).toBeVisible();
  await expect(pago).toContainText(/Ya pagó\s*-S\/.100\.20/);
});

test("pago de tarjeta: se guarda con su día y su cuenta, y sale en Transacciones sin ser un gasto", async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 11, 29, 10));
  await conSesion(page);
  const guardados = await conPagos(page);
  const [debito, , , credito] = DATOS.tarjetas as { Id: number; Tipo: string }[];
  await page.route("**/api/tarjetas", (r) => r.fulfill({ json: [{ ...debito, Id: 9, Tipo: "D" }, { ...credito, Id: 2, Tipo: "C", Ultimos4: "1357", DiaCorte: 25, DiaPago: 20 }] }));
  await page.route("**/api/transacciones", (r) => r.fulfill({ json: [{ ...tx(1, comida, 200, "TIENDA"), Fecha: "2026-12-10T00:00:00.000Z", TarjetaId: 2 }] }));
  await page.goto("/tarjetas?tarjeta=2");
  const pago = page.getByRole("region", { name: "Por pagar" });
  await pago.getByRole("button", { name: "Ya pagué" }).click();
  await expect(pago.getByLabel("¿Cuánto pagó?")).toHaveValue("200.00");
  await expect(pago.getByLabel("¿Qué día?")).toHaveValue("2026-12-29");
  await pago.getByLabel("¿Qué día?").fill("2026-12-28");
  for (const [ancho, alto] of [[320, 800], [1920, 945]]) {
    await page.setViewportSize({ width: ancho, height: alto });
    await page.waitForTimeout(500);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    await page.screenshot({ path: `test-results/ya-pague-${ancho}.png`, fullPage: true });
  }
  await pago.getByRole("button", { name: "Guardar" }).click();
  await expect(pago).toContainText("Pagada");
  await expect(pago.getByRole("list", { name: "Pagos que anotó" })).toContainText(/Pagó el 28 dic con .*S\/.200\.00/);
  await expect(page.getByText("Pago anotado")).toBeVisible();
  await expect(pago.getByLabel("¿Cuánto pagó?")).toBeHidden();
  expect(guardados).toEqual([{ Id: 1, TarjetaId: 2, CuentaId: 9, Fecha: "2026-12-28", Monto: 200 }]);
  await page.screenshot({ path: "test-results/ya-pague-listo.png", fullPage: true });
  await page.goto("/transacciones");
  await expect(page.getByRole("main")).toContainText(/Pagó .*1357/);
  await expect(page.getByRole("main")).toContainText(/2 movimientos · S\/.-200\.00/); // el total es solo la compra
  await page.screenshot({ path: "test-results/ya-pague-transacciones.png" });
});

test("pago de tarjeta repetido: no se anota dos veces, salvo que diga que es otro", async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 11, 29, 10));
  await conSesion(page);
  const guardados = await conPagos(page);
  await page.route("**/api/tarjetas", (r) => r.fulfill({ json: [{ ...(DATOS.tarjetas as object[])[3], Id: 2, Ultimos4: "1357", DiaCorte: 25, DiaPago: 20 }] }));
  await page.route("**/api/transacciones", (r) => r.fulfill({ json: [{ ...tx(1, comida, 200, "TIENDA"), Fecha: "2026-12-10T00:00:00.000Z", TarjetaId: 2 }] }));
  await page.goto("/tarjetas?tarjeta=2");
  const pago = page.getByRole("region", { name: "Por pagar" });
  const anotar = async () => {
    await pago.getByRole("button", { name: /pagué|Anotar/ }).first().click();
    await pago.getByLabel("¿Cuánto pagó?").fill("50");
    await pago.getByRole("button", { name: "Guardar" }).click();
  };
  await anotar();
  await expect(pago).toContainText("150.00");
  await anotar();
  const pregunta = page.getByRole("alertdialog").or(page.getByRole("dialog")).filter({ hasText: "Ese pago ya está anotado" });
  await expect(pregunta).toContainText("lo avisó su banco");
  await page.screenshot({ path: "test-results/pago-repetido.png" });
  await pregunta.getByRole("button", { name: "Cancelar" }).click();
  await expect(pago.getByLabel("¿Cuánto pagó?")).toBeHidden();
  expect(guardados).toHaveLength(1);
  await anotar();
  await pregunta.getByRole("button", { name: "Es otro pago" }).click();
  await expect(pago).toContainText("100.00");
  expect(guardados).toHaveLength(2);
});

test("tarjeta: con el estado de cuenta subido, lo que debe es el total del banco", async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 11, 29, 10));
  await conSesion(page);
  await conPagos(page);
  const compra = (Id: number, Fecha: string, Monto: number) => ({ ...tx(Id, comida, Monto, "TIENDA"), Fecha: `${Fecha}T00:00:00.000Z`, TarjetaId: 2 });
  await page.route("**/api/tarjetas", (r) => r.fulfill({ json: [{ ...(DATOS.tarjetas as object[])[3], Id: 2, Ultimos4: "1357", DiaCorte: 25, DiaPago: 20 }] }));
  await page.route("**/api/transacciones", (r) => r.fulfill({ json: [compra(1, "2026-12-10", 100), compra(2, "2026-12-26", 40)] }));
  await page.goto("/tarjetas?tarjeta=2");
  const pago = page.getByRole("region", { name: "Por pagar" });
  await expect(pago).toContainText("S/ 100.00"); // sin el estado, lo registrado
  await expect(pago).toContainText("Próximo aviso: 13 ene"); // 7 dias antes del 20
  await page.evaluate(() => {
    const ui = JSON.parse(localStorage.getItem("cf_ui") ?? '{"state":{},"version":0}');
    ui.state.estadosTarjeta = { 2: { cierres: [{ hasta: "2026-12-27", total: 108.5 }], pagos: [] } };
    localStorage.setItem("cf_ui", JSON.stringify(ui));
  });
  await page.reload();
  await expect(pago).toContainText(/Total de su estado al 27 dic\s*S\/.108\.50/);
  await expect(pago).toContainText(/Va para el pago del 20 feb\s*Incluye S\/.31\.50 que su banco aún no cobraba al 27 dic\s*S\/.31\.50/); // lo que el banco aun no cobraba
  await page.screenshot({ path: "test-results/total-del-banco.png", fullPage: true });
  await pago.getByRole("button", { name: /Ya pagué/ }).click();
  await expect(pago.getByLabel("¿Cuánto pagó?")).toHaveValue("108.50");
  await pago.getByRole("button", { name: "Guardar" }).click();
  await expect(pago).toContainText("Pagada");
});

for (const ancho of [320, 390, 1440])
  test(`pago que sigue a ${ancho}: se toca y muestra que lo forma`, async ({ page }) => {
    await page.clock.setFixedTime(new Date(2026, 11, 29, 10));
    await page.setViewportSize({ width: ancho, height: 900 });
    await conSesion(page);
    const compra = (Id: number, Fecha: string, Monto: number, Nombre: string) => ({ ...tx(Id, comida, Monto, Nombre), Fecha: `${Fecha}T00:00:00.000Z`, TarjetaId: 2 });
    await page.route("**/api/estados-tarjeta", (r) => r.fulfill({ json: { Disponible: true, Tarjetas: { 2: { cierres: [{ hasta: "2026-12-27", total: 150 }], pagos: [] } } } }));
    await page.route("**/api/tarjetas", (r) => r.fulfill({ json: [{ ...(DATOS.tarjetas as object[])[3], Id: 2, Ultimos4: "1357", DiaCorte: 25, DiaPago: 20 }] }));
    await page.route("**/api/transacciones", (r) => r.fulfill({ json: [
      compra(1, "2026-12-05", 100, "Mercado"), compra(2, "2026-12-08", 50, "LAPTOP 02/06"), compra(3, "2026-12-26", 31.5, "Cena de fin de semana"), compra(4, "2026-12-27", 20, "Taxi"),
      ...[1, 2, 3, 4, 5].map((n) => compra(10 + n, "2026-12-28", n, `Compra ${n}`)),
    ] }));
    await page.goto("/tarjetas?tarjeta=2");
    const s = page.getByRole("region", { name: "Pago del 20 feb" });
    await expect(s).toContainText("S/ 116.50"); // 51.50 + 15 + 50
    await s.getByRole("button", { name: "Ver detalle" }).click();
    const d = page.getByRole("dialog", { name: "Pago del 20 feb" });
    await expect(d).toContainText("S/ 116.50");
    const lista = d.getByRole("listitem");
    await expect(lista).toHaveCount(2); // empieza abierto el primer grupo
    await expect(d).toContainText("Cena de fin de semana");
    await page.waitForTimeout(400);
    await page.screenshot({ path: `test-results/siguiente-${ancho}.png` });
    await d.getByRole("button", { name: /Cuotas que le tocan/ }).click();
    await expect(lista).toHaveCount(1);
    await expect(lista).toContainText(/Laptop.*Cuota 3 de 6/);
    await d.getByRole("button", { name: /Cuotas que le tocan/ }).click();
    await expect(lista).toHaveCount(0);
    await d.getByRole("button", { name: /Compras desde/ }).click();
    await expect(lista).toHaveCount(5);
    // Cabe entera, tambien en un celular echado: la lista se desliza dentro
    await page.setViewportSize({ width: ancho === 1440 ? 1440 : 700, height: 500 });
    await page.waitForTimeout(200);
    const caja = (await d.boundingBox())!;
    expect(caja.y).toBeGreaterThanOrEqual(0);
    expect(caja.y + caja.height).toBeLessThanOrEqual(500);
    await lista.last().scrollIntoViewIfNeeded();
    await expect(lista.last()).toBeInViewport();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    await page.mouse.click(4, 4); // afuera
    await expect(d).toBeHidden();
  });

test("tarjeta: tras el corte muestra lo consumido en el periodo anterior", async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 11, 29, 10));
  await conSesion(page);
  const compra = (Id: number, Fecha: string, Monto: number) => ({ ...tx(Id, comida, Monto, "Compra"), Fecha: `${Fecha}T00:00:00.000Z`, TarjetaId: 2 });
  await page.route("**/api/tarjetas", (r) => r.fulfill({ json: [{ ...(DATOS.tarjetas as object[])[3], DiaCorte: 25, DiaPago: null, LineaCredito: 1800 }] }));
  await page.route("**/api/transacciones", (r) => r.fulfill({ json: [compra(1, "2026-12-19", 90.8), compra(2, "2026-11-25", 500)] }));
  await page.goto("/tarjetas");
  const consumo = page.getByRole("region", { name: "Consumo de la tarjeta" });
  await expect(consumo).toContainText("S/ 0.00");
  await expect(consumo).toContainText(/Periodo anterior \(26.nov\.? al 25.dic\.?\)S\/.90\.80/);
  await page.setViewportSize({ width: 375, height: 812 });
  await consumo.scrollIntoViewIfNeeded();
  await page.waitForTimeout(500);
  await consumo.screenshot({ path: "test-results/periodo-anterior.png" });
});

test("estado de cuenta: una cuota se guarda en el mes en que se cobra", async ({ page }) => {
  await conSesion(page);
  await page.goto("/tarjetas");
  await page.getByRole("button", { name: "Importar estado de cuenta" }).click();
  const dialogo = page.getByRole("dialog");
  await dialogo.getByLabel("Elegir archivo PDF").setInputFiles(pdf([
    [40, 760, "Fecha de corte: 25/11/2024"], [40, 720, "05/09/2024"], [120, 720, "SAGA CUOTA 03/06"], [398, 720, "200.00"], [40, 700, "20/11/2024"], [120, 700, "PLAZA VEA"], [398, 700, "30.00"], [40, 660, "Total facturado S/ 230.00"],
  ]));
  const fila = dialogo.getByRole("listitem").filter({ hasText: "SAGA" });
  await expect(fila).toContainText("Cuota 3/6 · quedan 3");
  await expect(dialogo).toContainText("coincide con el total del banco: S/ 230.00");
  await expect(fila).toContainText(/05 nov\.? 2024/);
  await page.setViewportSize({ width: 375, height: 812 });
  await page.waitForTimeout(400);
  await page.screenshot({ path: "test-results/cuotas.png" });
});

test("estado de cuenta: corrige lo que se registro mal, sin duplicarlo", async ({ page }) => {
  await conSesion(page);
  const malo = (Id: number, Fecha: string, Monto: number, Descripcion: string, TarjetaId: number | null) => ({ ...tx(Id, comida, Monto, Descripcion), Fecha: `${Fecha}T00:00:00.000Z`, TarjetaId });
  // El primero se pago con Plin, que descuenta de esta tarjeta: se corrige y sigue siendo de Plin
  const plin = { Id: 7, Banco: "Plin", Alias: "PLIN", Tipo: "B", Ultimos4: null, Marca: null, Moneda: "PEN", LineaCredito: null, DiaCorte: null, DiaPago: null, VinculadaId: 2, Fondos: null };
  await page.route("**/api/tarjetas", (r) => r.fulfill({ json: [plin, ...(DATOS.tarjetas as object[])] }));
  await page.route("**/api/transacciones", (r) => r.fulfill({ json: [malo(21, "2024-11-10", 7, "Eskisitos", 7), malo(22, "2024-11-12", 30, "Wong", null), malo(23, "2024-11-15", 5, "Taxi Uber", 2)] }));
  const cambios: [string, string, unknown][] = [];
  await page.route(/\/api\/transacciones\/(\d+|importar)$/, (r) => { cambios.push([r.request().method(), r.request().url().split("/").pop()!, r.request().postDataJSON()]); return r.fulfill({ json: {} }); });
  await page.goto("/tarjetas");
  await page.getByRole("button", { name: "Importar estado de cuenta" }).click();
  const dialogo = page.getByRole("dialog");
  await dialogo.getByLabel("Elegir archivo PDF").setInputFiles(pdf(["10/11/2024|IZI ESKISITOS|70.00", "12/11/2024|WONG|30.00", "16/11/2024|UBER TRIP|9.00"].flatMap((f, i) => f.split("|").map((t, j) => [[40, 120, 398][j], 720 - i * 20, t] as [number, number, string]))));
  await expect(dialogo.getByText("Corrige lo que registró:")).toHaveCount(2);
  await dialogo.getByLabel("Registrar WONG").check(); // solo le falta la tarjeta: se corrige si lo marca
  await expect(dialogo.getByRole("listitem").filter({ hasText: "WONG" })).toContainText("sin tarjeta");
  await page.waitForTimeout(400);
  await page.screenshot({ path: "test-results/corregir.png" });
  await page.setViewportSize({ width: 375, height: 812 });
  await page.waitForTimeout(400);
  await page.screenshot({ path: "test-results/corregir-movil.png" });
  await dialogo.getByRole("listitem").filter({ hasText: "UBER" }).getByRole("button", { name: "Es otro gasto" }).click();
  await dialogo.getByRole("button", { name: "Guardar cambios" }).click();
  await expect(page.locator("[data-sonner-toast]")).toContainText("1 gasto registrado y 2 gastos corregidos");
  expect(cambios).toEqual([
    ["PATCH", "21", { Monto: 70, Fecha: "2024-11-10", CategoriaId: 2 }],
    ["PATCH", "22", { Monto: 30, Fecha: "2024-11-12", TarjetaId: 2, CategoriaId: 2 }],
    ["POST", "importar", { TarjetaId: 2, Movimientos: [expect.objectContaining({ Descripcion: "UBER TRIP", Monto: 9 })] }],
  ]);
});

test("importar estado de cuenta: revisa, omite lo repetido y guarda lo marcado", async ({ page }) => {
  await conSesion(page);
  const enviados: unknown[] = [];
  await page.route("**/api/transacciones/importar", (r) => { enviados.push(r.request().postDataJSON()); return r.fulfill({ status: 201, json: { guardados: 2 } }); });
  const [a, m, d] = hoy.split("-");
  const dia = `${d}/${m}/${a}`;
  await page.goto("/tarjetas");
  await page.getByRole("button", { name: "Importar estado de cuenta" }).click();
  const dialogo = page.getByRole("dialog");
  await dialogo.getByLabel("Elegir archivo PDF").setInputFiles({ name: "x.pdf", mimeType: "application/pdf", buffer: Buffer.from("no es un pdf") });
  await expect(dialogo.getByRole("alert")).toContainText("no es un PDF válido");
  await page.screenshot({ path: "test-results/importar-subir.png" });
  await dialogo.getByLabel("Elegir archivo PDF").setInputFiles(pdf([
    [40, 760, "TARJETA **** **** **** 1111"], [40, 740, "Fecha"], [120, 740, "Detalle"], [400, 740, "Soles"], [500, 740, "Dolares"],
    [40, 720, dia], [120, 720, "PLAZA VEA LIMA"], [398, 720, "45.90"],
    [40, 700, dia], [120, 700, "MERCADO CENTRAL"], [394, 700, "386.40"], // ya registrado
    [40, 680, dia], [120, 680, "NETFLIX"], [506, 680, "12.99"],
    [40, 660, dia], [120, 660, "SEGURO DESGRAVAMEN"], [402, 660, "9.90"],
    [40, 640, dia], [120, 640, "PAGO RECIBIDO GRACIAS"], [394, 640, "500.00"],
  ]));
  await dialogo.getByRole("button", { name: /^Mostrar todo/ }).click();
  await expect(dialogo.getByRole("listitem")).toHaveCount(5);
  await expect(dialogo.getByRole("alert")).toContainText("•• 1111");
  await expect(dialogo.getByLabel("Registrar MERCADO CENTRAL")).not.toBeChecked();
  await expect(dialogo.getByRole("listitem").filter({ hasText: "PAGO RECIBIDO GRACIAS" })).toContainText(/Pago de tarjeta\s*S\/.500\.00/);
  await expect(dialogo.getByLabel("Registrar NETFLIX")).not.toBeChecked();
  await expect(dialogo.getByLabel("Categoría de PLAZA VEA LIMA")).toHaveValue("2");
  await expect(dialogo).toContainText("S/ 55.80 en 2 de 5");
  await page.waitForTimeout(300);
  await page.screenshot({ path: "test-results/importar-lista.png" });
  await dialogo.getByRole("button", { name: "Registrar gastos" }).click();
  await expect(page.getByText(/Complete el monto en soles y la categoría de "SEGURO/)).toBeVisible();
  await dialogo.getByLabel("Categoría de SEGURO DESGRAVAMEN").selectOption("3");
  await page.setViewportSize({ width: 320, height: 640 });
  await page.waitForTimeout(300);
  expect(await dialogo.evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(0);
  await page.screenshot({ path: "test-results/importar-320.png" });
  await dialogo.getByRole("button", { name: "Registrar gastos" }).click();
  await expect(dialogo).toBeHidden();
  expect(enviados).toEqual([{ TarjetaId: 2, Movimientos: [
    { CategoriaId: 2, Monto: 45.9, Fecha: hoy, Descripcion: "PLAZA VEA LIMA" }, { CategoriaId: 3, Monto: 9.9, Fecha: hoy, Descripcion: "SEGURO DESGRAVAMEN" },
  ] }]);
});

test("importar en otra tarjeta: reconoce la del archivo y deja cambiarla", async ({ page }) => {
  await conSesion(page);
  const enviados: { TarjetaId: number }[] = [];
  await page.route("**/api/transacciones/importar", (r) => { enviados.push(r.request().postDataJSON()); return r.fulfill({ status: 201, json: { guardados: 1 } }); });
  const [a, m, d] = hoy.split("-");
  const tarjetas = await (async () => { const r = page.waitForResponse("**/api/tarjetas"); await page.goto("/tarjetas"); return (await (await r).json()) as { Id: number; Ultimos4: string }[]; })();
  const dialogo = page.getByRole("dialog");
  const subir = async (abierta: number, digitos: string) => {
    await page.goto(`/tarjetas?tarjeta=${abierta}`);
    await page.getByRole("button", { name: "Importar estado de cuenta" }).click();
    await dialogo.getByLabel("Elegir archivo PDF").setInputFiles(pdf([[40, 760, `TARJETA **** **** **** ${digitos}`], [40, 720, `${d}/${m}/${a}`], [120, 720, "PLAZA VEA LIMA"], [398, 720, "45.90"]]));
  };
  const [una, otra] = tarjetas.filter((t) => t.Ultimos4);
  await subir(una.Id, otra.Ultimos4);
  const destino = dialogo.getByLabel(/Se registrará en/);
  await expect(dialogo).toContainText("El archivo es de otra tarjeta");
  await expect(destino).toContainText(otra.Ultimos4);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(300);
  await page.screenshot({ path: "test-results/importar-otra-390.png" });
  await page.setViewportSize({ width: 1280, height: 720 });
  await dialogo.getByRole("button", { name: "Registrar gastos" }).click();
  await expect(dialogo).toBeHidden();
  // Se puede corregir a mano
  await subir(una.Id, otra.Ultimos4);
  await elegirTarjeta(page, destino, new RegExp(una.Ultimos4));
  await expect(dialogo.getByRole("alert")).toContainText(`•• ${otra.Ultimos4}`);
  await dialogo.getByRole("button", { name: "Registrar gastos" }).click();
  await expect(dialogo).toBeHidden();
  // En automatico tambien se guarda en la del archivo
  await page.getByRole("button", { name: "Importar estado de cuenta" }).click();
  await dialogo.getByRole("switch").click();
  await page.keyboard.press("Escape");
  await subir(una.Id, otra.Ultimos4);
  await expect(dialogo).toBeHidden();
  expect(enviados.map((e) => e.TarjetaId)).toEqual([otra.Id, una.Id, otra.Id]);
});

test("importar con el numero anterior de una tarjeta renovada: lo recuerda", async ({ page }) => {
  await conSesion(page);
  const [a, m, d] = hoy.split("-");
  const r = page.waitForResponse("**/api/tarjetas");
  await page.goto("/tarjetas");
  const lista = (await (await r).json()) as { Id: number; Tipo: string; Ultimos4: string; NumerosAnteriores?: string[] }[];
  const [una, otra] = lista.filter((t) => t.Ultimos4);
  const cambios: unknown[] = [];
  const enviados: { TarjetaId: number }[] = [];
  await page.route("**/api/tarjetas", (x) => (x.request().method() === "GET" ? x.fulfill({ json: lista }) : x.fallback()));
  await page.route("**/api/transacciones/importar", (x) => { enviados.push(x.request().postDataJSON()); return x.fulfill({ status: 201, json: { guardados: 1 } }); });
  await page.route(/\/api\/tarjetas\/\d+(\/numeros-anteriores)?$/, (x) => {
    if (x.request().url().endsWith("anteriores")) { una.NumerosAnteriores = x.request().postDataJSON().Numeros; cambios.push(una.NumerosAnteriores); }
    return x.fulfill({ json: {} });
  });
  const dialogo = page.getByRole("dialog");
  const subir = async (abierta: number) => {
    await page.goto(`/tarjetas?tarjeta=${abierta}`);
    await page.getByRole("button", { name: "Importar estado de cuenta" }).click();
    await dialogo.getByLabel("Elegir archivo PDF").setInputFiles(pdf([[40, 760, "TARJETA **** **** **** 6543"], [40, 720, `${d}/${m}/${a}`], [120, 720, "PLAZA VEA LIMA"], [398, 720, "45.90"]]));
  };
  await subir(una.Id);
  await expect(dialogo.getByRole("alert")).toContainText("¿Es la misma");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(300);
  await page.screenshot({ path: "test-results/importar-renovada-390.png" });
  await page.setViewportSize({ width: 1280, height: 720 });
  await dialogo.getByRole("button", { name: "Sí, es la misma" }).click();
  await expect(dialogo.getByRole("alert")).toHaveCount(0);
  await dialogo.getByRole("button", { name: "Registrar gastos" }).click();
  await expect(dialogo).toBeHidden();
  // Desde otra tarjeta tambien va a la renovada
  await subir(otra.Id);
  await expect(dialogo.getByLabel(/Se registrará en/)).toContainText(una.Ultimos4!);
  await dialogo.getByRole("button", { name: "Registrar gastos" }).click();
  await expect(dialogo).toBeHidden();
  expect(enviados.map((e) => e.TarjetaId)).toEqual([una.Id, una.Id]);
  // Y se puede corregir al editarla
  await page.goto(`/tarjetas?tarjeta=${una.Id}`);
  await page.getByRole("button", { name: "Editar" }).click();
  const anteriores = dialogo.getByLabel(/Números anteriores/);
  await expect(anteriores).toHaveValue("6543");
  await anteriores.fill("6543, 77");
  await dialogo.getByRole("button", { name: "Guardar cambios" }).click();
  await expect(page.getByText("Cada número anterior debe tener 4 dígitos")).toBeVisible();
  await anteriores.fill("6543, 7788");
  await page.waitForTimeout(300);
  await page.screenshot({ path: "test-results/editar-anteriores.png" });
  await dialogo.getByRole("button", { name: "Guardar cambios" }).click();
  await expect(dialogo).toBeHidden();
  expect(cambios).toEqual([["6543"], ["6543", "7788"]]);
});

test("importado en la tarjeta equivocada: se pasa a la correcta o se retira", async ({ page }) => {
  await conSesion(page);
  const [a, m, d] = hoy.split("-");
  const r = page.waitForResponse("**/api/tarjetas");
  await page.goto("/tarjetas");
  const [una, otra] = ((await (await r).json()) as { Id: number; Ultimos4: string }[]).filter((t) => t.Ultimos4);
  const comida = { Id: 2, Nombre: "Alimentacion", Tipo: "G" };
  const g = (Id: number, Descripcion: string, Monto: number) => ({ Id, UsuarioId: 1, CategoriaId: 2, Monto, Fecha: `${hoy}T00:00:00.000Z`, Descripcion, TarjetaId: otra.Id, categoria: comida });
  let lista = [g(901, "PLAZA VEA LIMA", 45.9), g(902, "TAMBO", 8), g(903, "almuerzo", 20)];
  const enviados: [string, unknown][] = [];
  await page.route("**/api/transacciones", (x) => (x.request().method() === "GET" ? x.fulfill({ json: lista }) : x.fallback()));
  await page.route(/\/api\/transacciones\/(mover|retirar)$/, (x) => {
    const cuerpo = x.request().postDataJSON() as { Ids: number[]; TarjetaId?: number };
    enviados.push([x.request().url().split("/").pop()!, cuerpo]);
    lista = cuerpo.TarjetaId ? lista.map((t) => (cuerpo.Ids.includes(t.Id) ? { ...t, TarjetaId: cuerpo.TarjetaId! } : t)) : lista.filter((t) => !cuerpo.Ids.includes(t.Id));
    return x.fulfill({ json: {} });
  });
  await page.goto(`/tarjetas?tarjeta=${una.Id}`);
  await page.getByRole("button", { name: "Importar estado de cuenta" }).click();
  const dialogo = page.getByRole("dialog", { name: "Revise sus consumos" });
  await page.getByLabel("Elegir archivo PDF").setInputFiles(pdf([[40, 760, `TARJETA **** **** **** ${una.Ultimos4}`],
    ...[["PLAZA VEA LIMA", "45.90"], ["TAMBO", "8.00"], ["FONDA SOL", "20.00"]].flatMap(([t, v], i): [number, number, string][] => [[40, 720 - i * 20, `${d}/${m}/${a}`], [120, 720 - i * 20, t], [398, 720 - i * 20, v]])]));
  await expect(dialogo.getByRole("status").first()).toContainText("ya se importó en");
  await expect(dialogo.getByRole("status").first()).toContainText("2 gastos · S/ 53.90");
  for (const [ancho, alto] of [[390, 844], [1280, 720]]) {
    await page.setViewportSize({ width: ancho, height: alto });
    await page.waitForTimeout(300);
    expect(await dialogo.evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(0);
    await page.screenshot({ path: `test-results/importar-pasar-${ancho}.png` });
  }
  // La misma compra con las dos tarjetas: se puede registrar aparte
  await dialogo.getByRole("button", { name: "Es otro gasto: TAMBO" }).click();
  await expect(dialogo.getByLabel("Registrar TAMBO")).toBeChecked();
  await expect(dialogo.getByRole("button", { name: "Registrar gastos" })).toBeEnabled();
  await dialogo.getByRole("button", { name: /^Pasar a/ }).click();
  await expect(page.getByText(/Gastos pasados a/)).toBeVisible();
  await expect(dialogo.getByRole("button", { name: /^Pasar a/ })).toHaveCount(0);
  await dialogo.getByRole("button", { name: /^Mostrar todo/ }).click();
  await dialogo.getByRole("button", { name: "Retirar" }).click();
  const pregunta = page.getByRole("alertdialog").or(page.getByRole("dialog", { name: "¿Retirar lo importado?" })).first();
  await expect(pregunta).toContainText("2 gastos · S/ 53.90");
  await page.waitForTimeout(300);
  await page.screenshot({ path: "test-results/importar-retirar.png" });
  await pregunta.getByRole("button", { name: "Retirar" }).click();
  await expect(page.getByText("Importación retirada")).toBeVisible();
  await expect(dialogo.getByLabel("Registrar TAMBO")).toBeChecked(); // vuelve a la lista como nuevo
  expect(enviados).toEqual([["mover", { Ids: [901, 902], TarjetaId: una.Id }], ["retirar", { Ids: [901, 902] }]]);
});

for (const solo of [false, true]) test(`importar con dos ventanas abiertas${solo ? ", en automatico" : ""}: no duplica lo que ya entro por la otra`, async ({ page }) => {
  await conSesion(page);
  const [a, m, d] = hoy.split("-");
  let lista: unknown[] = [];
  const enviados: { Movimientos: { Descripcion: string }[] }[] = [];
  await page.route("**/api/transacciones", (r) => (r.request().method() === "GET" ? r.fulfill({ json: lista }) : r.fallback()));
  await page.route("**/api/transacciones/importar", (r) => { enviados.push(r.request().postDataJSON()); return r.fulfill({ status: 201, json: { guardados: 1, Ids: [990] } }); });
  await page.goto("/tarjetas");
  await page.getByRole("button", { name: "Importar estado de cuenta" }).click();
  const dialogo = page.getByRole("dialog");
  const entraPorOtra = () => { lista = [{ Id: 950, UsuarioId: 1, CategoriaId: 2, Monto: 45.9, Fecha: `${hoy}T00:00:00.000Z`, Descripcion: "PLAZA VEA LIMA", TarjetaId: 2, categoria: { Id: 2, Nombre: "Alimentacion", Tipo: "G" } }]; };
  if (solo) { await dialogo.getByRole("switch").click(); entraPorOtra(); }
  await dialogo.getByLabel("Elegir archivo PDF").setInputFiles(pdf([["PLAZA VEA LIMA", "45.90"], ["TAMBO", "8.00"]].flatMap(([t, v], i): [number, number, string][] => [[40, 720 - i * 20, `${d}/${m}/${a}`], [120, 720 - i * 20, t], [398, 720 - i * 20, v]])));
  if (!solo) {
    await expect(dialogo.getByRole("listitem")).toHaveCount(2);
    entraPorOtra();
    await dialogo.getByRole("button", { name: "Registrar gastos" }).click();
  }
  await expect(page.getByText(/ya se registró desde otra ventana/)).toBeVisible();
  expect(enviados).toEqual([]);
  await dialogo.getByRole("button", { name: /^Mostrar todo/ }).click();
  await expect(dialogo.getByLabel("Registrar PLAZA VEA LIMA")).not.toBeChecked();
  await expect(dialogo.getByLabel("Registrar TAMBO")).toBeChecked();
  await dialogo.getByRole("button", { name: "Registrar gastos" }).click();
  await expect(dialogo).toBeHidden();
  expect(enviados.map((e) => e.Movimientos.map((x) => x.Descripcion))).toEqual([["TAMBO"]]);
});

test("estado de cuenta antiguo sin anio: pregunta el mes antes de guardar", async ({ page }) => {
  await conSesion(page);
  await page.goto("/tarjetas");
  await page.getByRole("button", { name: "Importar estado de cuenta" }).click();
  const dialogo = page.getByRole("dialog");
  await dialogo.getByLabel("Elegir archivo PDF").setInputFiles(pdf([[40, 720, "03 FEB"], [120, 720, "PLAZA VEA LIMA"], [398, 720, "45.90"]]));
  const guardar = dialogo.getByRole("button", { name: "Registrar gastos" });
  await expect(guardar).toBeDisabled();
  await dialogo.getByLabel(/De qué mes es/).fill("2024-02");
  await expect(dialogo.getByRole("listitem")).toContainText("2024");
  await expect(guardar).toBeEnabled();
  await page.waitForTimeout(300);
  await page.screenshot({ path: "test-results/importar-sin-anio.png" });
});

test("tarjeta predeterminada: se elige en el Wallet y sale al registrar un gasto", async ({ page }) => {
  await conSesion(page);
  await page.goto("/tarjetas");
  await page.getByRole("button", { name: "Usar como predeterminada" }).click();
  await expect(page.getByRole("button", { name: "Predeterminada", exact: true })).toBeVisible();
  for (const [ancho, alto] of [[1280, 900], [375, 812]]) {
    await page.setViewportSize({ width: ancho, height: alto });
    await page.waitForTimeout(400);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    await page.screenshot({ path: `test-results/wallet-fondo-${ancho}.png` });
  }
  await page.evaluate(() => document.documentElement.classList.add("dark"));
  await page.screenshot({ path: "test-results/wallet-fondo-oscuro.png" });
  await page.goto("/transacciones");
  await expect(page.getByText(/movimiento/).first()).toBeVisible();
  await page.getByRole("button", { name: "Nueva transacción" }).click();
  await expect(page.getByLabel("Pagado con")).toContainText("0937");
  await page.getByRole("button", { name: "Cancelar" }).click();
  await page.goto("/tarjetas");
  await page.getByRole("button", { name: "Predeterminada", exact: true }).click();
  await expect(page.getByRole("button", { name: "Usar como predeterminada" })).toBeVisible();
});

test("estado de cuenta: un pago de tarjeta no es un gasto, dice de donde salio y avisa al guardar", async ({ page }) => {
  await conSesion(page);
  const enviados: { Movimientos: { Monto: number }[] }[] = [];
  await page.route("**/api/transacciones/importar", (r) => { enviados.push(r.request().postDataJSON()); return r.fulfill({ status: 201, json: { guardados: 2 } }); });
  await page.route("**/api/buzon", (r) => r.fulfill({ json: { Disponible: true, Direccion: null, Enlace: null, UltimaLectura: null, Error: null, SinLeer: [], Anteriores: null, Movimientos: [
    { Id: 1, Tipo: "T", Fecha: "2024-11-27", Hora: "08:50", Monto: 150.4, Cuenta: "011", Tarjeta: "1111", Detalle: null, TransaccionId: null }] } }));
  await page.route("**/api/tarjetas", (r) => r.fulfill({ json: [{ Id: 2, Banco: "BCP", Alias: "", Tipo: "C", Ultimos4: "1111", Marca: "VISA", Moneda: "PEN", LineaCredito: 3000, DiaCorte: 25, DiaPago: 12, Cuentas: [], NumerosAnteriores: [] }, { Id: 9, Banco: "BCP", Alias: "", Tipo: "D", Ultimos4: "2222", Marca: "VISA", Moneda: "PEN", Cuentas: ["011"], NumerosAnteriores: [] }] }));
  await page.goto("/tarjetas?tarjeta=2");
  await page.getByRole("button", { name: "Importar estado de cuenta" }).click();
  const dialogo = page.getByRole("dialog");
  const filas: [string, string, string][] = [["28/11/2024", "PAGO DE TARJETA IO", "150.40-"], ["22/12/2024", "PAGO DE TARJETA IO", "90.80-"], ["01/12/2024", "UBER RIDES", "85.80"], ["19/12/2024", "UBER RIDES", "5.00"]];
  await dialogo.getByLabel("Elegir archivo PDF").setInputFiles(pdf(filas.flatMap(([f, d, m], i) => [[40, 720 - i * 20, f], [120, 720 - i * 20, d], [398, 720 - i * 20, m]] as [number, number, string][])));
  const pagos = dialogo.getByRole("listitem").filter({ hasText: "PAGO DE TARJETA IO" });
  await dialogo.getByRole("button", { name: /^Mostrar todo/ }).click();
  await expect(pagos.nth(0)).toContainText(/Salió de BCP •• 2222 el 27 nov.*8:50.*Pago de tarjeta\s*S\/.150\.40/);
  await expect(pagos.nth(1)).toContainText("Aún no se ve su salida en ninguna cuenta");
  await expect(pagos.getByRole("checkbox")).toHaveCount(0);
  await expect(dialogo).toContainText("S/ 90.80 en 2 de 4");
  await expect(dialogo.getByLabel("Monto en soles de UBER RIDES").nth(1)).toHaveValue("5.00");
  await page.waitForTimeout(300);
  await page.screenshot({ path: "test-results/importar-pagos.png" });
  for (const [n, i] of [["UBER RIDES", 0], ["UBER RIDES", 1]] as const) await dialogo.getByLabel(`Categoría de ${n}`).nth(i).selectOption("3");
  await dialogo.getByRole("button", { name: "Registrar gastos" }).click();
  const alerta = page.locator("[data-sonner-toast]");
  await expect(alerta).toContainText("2 gastos registrados");
  await expect(alerta).toContainText("S/ 90.80");
  expect(enviados[0].Movimientos.map((m) => m.Monto)).toEqual([85.8, 5]);
  await page.waitForTimeout(500);
  await page.screenshot({ path: "test-results/alerta.png" });
  await page.setViewportSize({ width: 375, height: 812 });
  await page.evaluate(() => document.documentElement.classList.add("dark"));
  await page.waitForTimeout(500);
  await page.screenshot({ path: "test-results/alerta-movil.png" });
  // En Transacciones cada pago sale una vez: con su cuenta si se conoce
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.route("**/api/transacciones", (r) => r.fulfill({ json: [{ ...tx(1, comida, 5, "UBER RIDES"), Fecha: "2024-12-19T00:00:00.000Z", TarjetaId: 2 }] }));
  await page.goto("/transacciones");
  await elegirMes(page, "2024");
  const filasPago = page.getByRole("row", { name: /Pagó BCP •• 1111/ });
  await expect(filasPago).toHaveCount(2);
  await expect(filasPago.nth(0)).toContainText(/22 dic.*-S\/.90\.80/);
  await expect(filasPago.nth(1)).toContainText(/27 nov.*BCP •• 2222.*-S\/.150\.40/);
  await page.screenshot({ path: "test-results/pagos-transacciones.png" });
});

const MESES = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Setiembre", "Octubre", "Noviembre", "Diciembre"];

test("transacciones: filtra por mes y recalcula el total", async ({ page }) => {
  await conSesion(page);
  const vieja = { ...tx(9, comida, 50, "Cena de febrero"), Fecha: "2024-02-29T00:00:00.000Z" };
  await page.route("**/api/transacciones", (r) => r.fulfill({ json: [...(DATOS.transacciones as object[]), vieja] }));
  await page.goto("/transacciones");
  const esteMes = MESES[Number(hoy.slice(5, 7)) - 1];
  await expect(page.getByRole("button", { name: `Mes: ${esteMes} de ${hoy.slice(0, 4)}` })).toBeVisible(); // empieza en el mes actual
  await expect(page.getByRole("button", { name: "Todas (3)" })).toBeVisible();
  await expect(page.getByText("Cena de febrero")).toBeHidden();
  await elegirMes(page, "2025", "Enero");
  await expect(page.getByText("No hay transacciones en enero de 2025.")).toBeVisible();
  await elegirMes(page, "2024", "Febrero"); // solo aparece porque tiene movimientos
  await expect(page.getByRole("button", { name: "Todas (1)" })).toBeVisible();
  await expect(page.getByText("Cena de febrero")).toBeVisible();
  await expect(page.getByText("Mercado")).toBeHidden();
  await expect(page.getByText("1 movimiento ·")).toContainText("50.00");
  const resumen = page.getByRole("region", { name: "Resumen del periodo" }); // las tarjetas siguen al filtro
  await expect(resumen).toContainText("Febrero de 2024");
  await expect(resumen).toContainText(/GastosS\/.50\.00/);
  await expect(resumen).toContainText(/BalanceS\/.-50\.00Falta registrar lo que recibió/);
  await expect(page.getByRole("region", { name: "Plan del mes" })).toBeHidden();
  for (const [ancho, alto] of [[1280, 800], [375, 812]]) {
    await page.setViewportSize({ width: ancho, height: alto });
    await page.waitForTimeout(400);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    await page.screenshot({ path: `test-results/filtro-mes-${ancho}.png` });
  }
  await elegirMes(page, hoy.slice(0, 4));
  await expect(page.getByRole("button", { name: "Todas (3)" })).toBeVisible();
  await expect(resumen).toContainText(`Todo ${hoy.slice(0, 4)}`);
  await expect(resumen).toContainText("2,913.60");
  await elegirMes(page, hoy.slice(0, 4), esteMes);
  await expect(page.getByRole("region", { name: "Plan del mes" })).toBeVisible();
});

test("transacciones: cuanto se gasto con cada tarjeta, y al tocarla solo lo suyo", async ({ page }) => {
  await conSesion(page);
  await page.route("**/api/transacciones", (r) => r.fulfill({ json: [
    tx(1, sueldo, 2000, "Sueldo"), { ...tx(2, casa, 300, "Internet"), TarjetaId: 3 }, { ...tx(3, casa, 150, "Luz"), TarjetaId: 3 }, { ...tx(4, casa, 100, "Agua"), TarjetaId: 2 }, tx(5, casa, 50, "Gas"),
  ] }));
  await page.goto("/transacciones");
  const gasto = page.getByRole("region", { name: "Gasto por tarjeta" });
  const tarjetas = gasto.getByRole("button");
  await expect(tarjetas).toHaveCount(5); // tambien las que no se usaron
  // Con pocas, la fila llena todo el ancho
  await page.setViewportSize({ width: 1900, height: 950 });
  const sobra = () => gasto.evaluate((s) => s.getBoundingClientRect().right - Math.max(...[...s.querySelectorAll("li")].map((l) => l.getBoundingClientRect().right)));
  await expect.poll(sobra).toBeLessThan(2);
  await page.screenshot({ path: "test-results/pocas-tarjetas-1900.png" });
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(tarjetas.nth(0)).toContainText(/5520.*S\/\s450\.00.*75 %/);
  await expect(tarjetas.nth(1)).toContainText(/0937.*S\/\s100\.00.*17 %/);
  await expect(tarjetas.nth(2)).toContainText(/Sin tarjeta.*S\/\s50\.00.*8 %/);
  await expect(gasto.getByRole("button", { name: /4821/ })).toContainText(/S\/\s0\.00.*0 %/);
  await tarjetas.nth(0).click();
  await expect(page.getByText("2 movimientos")).toBeVisible();
  await expect(page.getByText("Internet")).toBeVisible();
  await expect(page.getByText("Agua")).toBeHidden();
  await expect(tarjetas).toHaveCount(5); // las demas siguen a la vista para comparar
  for (const [ancho, alto] of [[320, 900], [1440, 900]]) {
    await page.setViewportSize({ width: ancho, height: alto });
    await page.waitForTimeout(400);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    await page.screenshot({ path: `test-results/gasto-tarjeta-${ancho}.png`, fullPage: true });
  }
  await page.evaluate(() => document.documentElement.classList.add("dark"));
  await page.waitForTimeout(300);
  await page.screenshot({ path: "test-results/gasto-tarjeta-oscuro.png" });
  await page.evaluate(() => document.documentElement.classList.remove("dark"));
  await page.getByRole("button", { name: /^Quitar/ }).click();
  await expect(page.getByText("5 movimientos")).toBeVisible();
  await tarjetas.nth(2).click();
  await expect(page.getByText("1 movimiento ")).toBeVisible();
  await expect(page.getByText("Gas", { exact: true })).toBeVisible();
});

test("gasto por tarjeta: con muchas se ven las de mas gasto y el resto al pedirlo", async ({ page }) => {
  await conSesion(page);
  const base = (DATOS.tarjetas as object[])[2];
  await page.route("**/api/tarjetas", (r) => r.fulfill({ json: Array.from({ length: 12 }, (_, i) => ({ ...base, Id: i + 1, Ultimos4: String(1001 + i) })) }));
  await page.route("**/api/transacciones", (r) => r.fulfill({ json: [{ ...tx(1, casa, 90, "Luz"), TarjetaId: 12 }, { ...tx(2, casa, 10, "Agua"), TarjetaId: 11 }] }));
  await page.goto("/transacciones");
  const gasto = page.getByRole("region", { name: "Gasto por tarjeta" });
  await expect(gasto.getByRole("listitem")).toHaveCount(5);
  await expect(gasto.getByRole("listitem").first()).toContainText(/1012.*S\/\s90\.00/);
  await page.setViewportSize({ width: 320, height: 800 });
  await expect(gasto.getByRole("listitem")).toHaveCount(3);
  await gasto.getByRole("button", { name: "Ver todas (12)" }).click();
  await expect(gasto.getByRole("listitem")).toHaveCount(12);
  await gasto.getByRole("button", { name: /1007/ }).click();
  await gasto.getByRole("button", { name: "Ver menos" }).click();
  await expect(gasto.getByRole("listitem")).toHaveCount(4); // la elegida sigue a la vista
  for (const [ancho, alto] of [[320, 800], [1440, 900]]) {
    await page.setViewportSize({ width: ancho, height: alto });
    await page.waitForTimeout(400);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    await page.screenshot({ path: `test-results/muchas-tarjetas-${ancho}.png` });
  }
});

test("transacciones: en enero el filtro pasa solo al nuevo año", async ({ page }) => {
  await page.clock.setFixedTime(new Date(2027, 0, 5, 10));
  await conSesion(page);
  await page.goto("/transacciones");
  await page.getByRole("button", { name: "Mes: Enero de 2027" }).click();
  const panel = page.getByRole("dialog", { name: "Elegir mes" });
  await expect(panel.getByRole("button", { name: "Enero de 2027" })).toHaveAttribute("aria-pressed", "true");
  await expect(panel.getByRole("button", { name: "Febrero de 2027" })).toBeDisabled(); // aun no llega
  await expect(panel.getByRole("button", { name: "Año siguiente" })).toBeDisabled();
  await panel.getByRole("button", { name: "Año anterior" }).click();
  await panel.getByRole("button", { name: "Año anterior" }).click();
  await expect(panel.getByRole("button", { name: "Diciembre de 2025" })).toBeEnabled();
  await expect(panel.getByRole("button", { name: "Año anterior" })).toBeDisabled(); // se empieza en 2025
  for (const ancho of [320, 1280]) {
    await page.keyboard.press("Escape");
    await expect(panel).toBeHidden();
    await page.setViewportSize({ width: ancho, height: 800 });
    await page.getByRole("button", { name: "Mes: Enero de 2027" }).click();
    await page.waitForTimeout(300);
    await page.screenshot({ path: `test-results/calendario-${ancho}.png` });
    await expect(panel.getByRole("button", { name: "Todo 2027" })).toBeInViewport({ ratio: 1 });
    const caja = (await panel.boundingBox())!;
    expect(caja.x).toBeGreaterThanOrEqual(0);
    expect(caja.x + caja.width).toBeLessThanOrEqual(ancho);
  }
  await page.keyboard.press("Escape");
  await expect(panel).toBeHidden();
});

test("importacion automatica: se activa, guarda lo nuevo y pregunta solo si hay dudas", async ({ page }) => {
  await conSesion(page);
  const otros = cat(4, "Otros gastos", "G", "#555555");
  const pago = { ...tx(8, otros, 150.40, "PAGO DE TARJETA IO"), Fecha: "2024-11-28T00:00:00.000Z", TarjetaId: 2 };
  let lista: object[] = [];
  const enviados: { Movimientos: { Descripcion: string }[] }[] = [];
  const borrados: string[] = [];
  await page.route("**/api/categorias", (r) => r.fulfill({ json: [sueldo, comida, casa, otros] }));
  await page.route("**/api/transacciones", (r) => r.fulfill({ json: lista }));
  await page.route("**/api/transacciones/importar", (r) => { enviados.push(r.request().postDataJSON()); return r.fulfill({ status: 201, json: { guardados: 2 } }); });
  await page.route("**/api/transacciones/8", (r) => { borrados.push(r.request().method()); lista = []; return r.fulfill({ json: {} }); });
  const archivo = (filas: [string, string, string][]) => pdf(filas.flatMap(([f, d, m], i) => [[40, 720 - i * 20, f], [120, 720 - i * 20, d], [398, 720 - i * 20, m]] as [number, number, string][]));
  const estado = archivo([["10/11/2024", "PLAZA VEA", "30.00"], ["12/11/2024", "COMERCIAL XYZ", "20.00"], ["20/11/2024", "PAGO DE TARJETA IO", "50.00-"]]);
  const dialogo = page.getByRole("dialog");
  const subir = async (f: typeof estado) => {
    await page.getByRole("button", { name: "Importar estado de cuenta" }).click();
    await dialogo.getByLabel("Elegir archivo PDF").setInputFiles(f);
  };
  await page.goto("/tarjetas");
  await page.getByRole("button", { name: "Importar estado de cuenta" }).click();
  const interruptor = dialogo.getByRole("switch", { name: "Registrar automáticamente" });
  await expect(interruptor).toHaveAttribute("aria-checked", "false");
  await interruptor.click();
  await page.waitForTimeout(400);
  await page.screenshot({ path: "test-results/automatico.png" });
  await page.reload(); // se recuerda
  await subir(estado);
  await expect(page.locator("[data-sonner-toast]")).toContainText("2 gastos registrados");
  await expect(page.locator("[data-sonner-toast]")).toContainText("1 sin registrar");
  await expect(dialogo).toBeHidden();
  expect(enviados.map((e) => e.Movimientos.map((m) => m.Descripcion))).toEqual([["PLAZA VEA", "COMERCIAL XYZ"]]);

  // En dolares: pregunta
  await subir(archivo([["10/11/2024", "NETFLIX US$", "12.99"]]));
  await expect(dialogo).toContainText("Revise antes de guardar: hay consumos en dólares");
  expect(enviados).toHaveLength(1);

  // Un pago ya guardado puede cubrir estos consumos: pregunta y permite quitarlo ahi mismo
  lista = [pago];
  await page.reload();
  await subir(estado);
  await expect(dialogo).toContainText("Ya registró un pago de S/ 150.40");
  await page.waitForTimeout(400);
  await page.screenshot({ path: "test-results/automatico-duda.png" });
  await dialogo.getByRole("button", { name: "Eliminar ese pago" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Eliminar" }).click();
  await expect(page.getByText("Pago eliminado")).toBeVisible();
  await dialogo.getByRole("button", { name: /^Mostrar todo/ }).click();
  await expect(dialogo.getByRole("listitem")).toHaveCount(3); // la lista sigue abierta
  await expect(dialogo.getByRole("button", { name: "Eliminar ese pago" })).toBeHidden();
  expect(borrados).toEqual(["DELETE"]);
  await dialogo.getByRole("button", { name: "Registrar gastos" }).click();
  await expect(dialogo).toBeHidden();
  expect(enviados).toHaveLength(2);
});

/* PDF cifrado de ejemplo (contrasena "clave123"), generado para esta prueba */
test("un PDF con contrasena la pide y no la guarda", async ({ page }) => {
  await conSesion(page);
  await page.goto("/boletas");
  await page.getByRole("button", { name: "Subir boleta" }).click();
  await page.getByLabel("Elegir archivo PDF").setInputFiles("e2e/con-clave.pdf");
  await page.getByLabel("Contraseña del PDF").fill("mala");
  await page.getByRole("button", { name: "Abrir" }).click();
  await expect(page.getByRole("alert")).toContainText("Esa contraseña no abre el archivo");
  await page.waitForTimeout(200);
  await page.screenshot({ path: "test-results/pdf-clave.png" });
  await page.getByLabel("Contraseña del PDF").fill("clave123");
  await page.getByRole("button", { name: "Abrir" }).click();
  await expect(page.getByLabel("Total de ingresos")).toHaveValue("1700");
  expect(await page.evaluate(() => JSON.stringify({ ...localStorage, ...sessionStorage }))).not.toContain("clave123");
});

test("mis boletas: lee el PDF, guarda el mes y pasa al plan", async ({ page }) => {
  await conSesion(page);
  let lista: object[] = [{ Mes: "2026-01", Ingresos: 1700, Descuentos: [{ Nombre: "AFP aporte", Monto: 170 }], Neto: 1530 }];
  const enviados: unknown[] = [];
  await page.route("**/api/plan-mensual", (r) => r.fulfill({ json: { Ingreso: 1700, Sueldo: 1700, Descuentos: [], Gasto: 1000 } }));
  await page.route("**/api/boletas", (r) => {
    if (r.request().method() === "PUT") {
      const b = r.request().postDataJSON();
      enviados.push(b);
      lista = [{ ...b, Neto: 1479.36 }, ...lista];
    }
    return r.fulfill({ json: lista });
  });
  await page.goto("/boletas");
  await expect(page.getByRole("list", { name: "Boletas de 2026" }).getByRole("heading", { name: "Enero de 2026" })).toBeVisible();
  await page.getByRole("button", { name: "Subir boleta" }).click();
  await page.getByLabel("Elegir archivo PDF").setInputFiles(pdf([
    [40, 760, "BOLETA DE PAGO FEBRERO 2026"], [40, 740, "SUELDO BASICO"], [160, 740, "1,700.00"], [240, 740, "APORTE OBLIGATORIO"], [380, 740, "170.00"], [440, 740, "ESSALUD"], [520, 740, "153.00"],
    [240, 720, "COMISION AFP"], [380, 720, "27.35"], [240, 700, "PRIMA DE SEGURO"], [380, 700, "23.29"],
    [40, 680, "TOTAL INGRESOS"], [160, 680, "1,700.00"], [240, 680, "TOTAL DESCUENTOS"], [380, 680, "220.64"], [40, 660, "NETO A PAGAR"], [160, 660, "1,479.36"],
  ]));
  const d = page.getByRole("dialog", { name: "Revise su boleta" });
  await expect(d.getByLabel("Mes")).toHaveValue("2026-02");
  await expect(d.getByLabel("Total de ingresos")).toHaveValue("1700");
  await expect(d).toContainText("S/ 1,479.36");
  await d.getByLabel("Monto del descuento 1").fill("150");
  await expect(d).toContainText("Su boleta dice S/ 1,479.36");
  await d.getByLabel("Monto del descuento 1").fill("170");
  await page.waitForTimeout(300);
  await page.screenshot({ path: "test-results/boleta-revisar.png" });
  await d.getByRole("button", { name: "Guardar" }).click();
  await expect(d).toBeHidden();
  expect(enviados).toEqual([{ Mes: "2026-02", Ingresos: 1700, Descuentos: [{ Nombre: "AFP aporte", Monto: 170 }, { Nombre: "AFP comisión", Monto: 27.35 }, { Nombre: "AFP seguro", Monto: 23.29 }] }]);
  await expect(page.getByText(/S\/\s50\.64 menos que en enero/)).toBeVisible();
  for (const [ancho, alto] of [[320, 700], [1280, 800]]) {
    await page.setViewportSize({ width: ancho, height: alto });
    await page.waitForTimeout(400);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    await page.screenshot({ path: `test-results/boletas-${ancho}.png` });
  }
  await page.getByRole("button", { name: "Usar también los próximos meses" }).click();
  const plan = page.getByRole("dialog", { name: "Editar plan del mes" });
  await expect(plan.getByLabel("Nombre del descuento 1")).toHaveValue("AFP");
  await expect(plan.getByLabel("Monto del descuento 1")).toHaveValue("220.64");
  await expect(plan.getByLabel(/Gasto máximo/)).toHaveValue("1000");
});

test("gratificacion y CTS: se reconocen solas y conviven con el sueldo del mes", async ({ page }) => {
  await conSesion(page);
  const sueldoDe = (Mes: string, Neto = 1500) => ({ Tipo: "M", Mes, Ingresos: 1700, Descuentos: [{ Nombre: "AFP", Monto: 1700 - Neto }], Neto, TransaccionId: null });
  let lista: object[] = [...["2026-07", "2026-06", "2026-05", "2026-04", "2026-03", "2026-02", "2026-01"].map((m, i) => sueldoDe(m, 1500 - i * 20)), sueldoDe("2025-12", 1400)];
  const enviados: { Tipo?: string }[] = [];
  const borrados: string[] = [];
  await page.route("**/api/boletas", (r) => {
    if (r.request().method() === "PUT") {
      const b = r.request().postDataJSON();
      enviados.push(b);
      lista = [...lista, { ...b, Neto: b.Ingresos, TransaccionId: null }].sort((x, y) => (y as { Mes: string }).Mes.localeCompare((x as { Mes: string }).Mes));
    }
    return r.fulfill({ json: lista });
  });
  await page.route("**/api/boletas/*", (r) => { borrados.push(r.request().url().split("/api")[1]); return r.fulfill({ json: {} }); });
  await page.goto("/boletas");
  const d = page.getByRole("dialog");
  const subir = async (textos: string[]) => {
    await page.getByRole("button", { name: "Subir boleta" }).click();
    await page.getByLabel("Elegir archivo PDF").setInputFiles(pdf(textos.map((t, i): [number, number, string] => [40, 760 - i * 20, t])));
  };
  await subir(["PLANILLA GRATIFICACION MES: 07 - 2026", "GRATIFICACION 1,700.00", "BONIFICACION EXTRAORDINARIA 153.00", "TOTAL INGRESOS 1,853.00", "NETO A PAGAR 1,853.00"]);
  await expect(d.getByRole("button", { name: "Gratificación" })).toHaveAttribute("aria-pressed", "true");
  await expect(d.getByLabel("Mes")).toHaveValue("2026-07");
  await expect(d).not.toContainText("se reemplazará"); // el sueldo de julio se queda
  await page.waitForTimeout(300);
  await page.screenshot({ path: "test-results/boleta-gratificacion.png" });
  await d.getByRole("button", { name: "Guardar" }).click();
  await expect(d).toBeHidden();
  await subir(["LIQUIDACION DE CTS", "PERIODO: NOVIEMBRE 2025 - ABRIL 2026", "MONTO A DEPOSITAR 991.67"]);
  await expect(d.getByRole("button", { name: "CTS" })).toHaveAttribute("aria-pressed", "true");
  await expect(d.getByLabel("Mes")).toHaveValue("2026-05");
  await expect(d.getByLabel(/Registrar el neto/)).not.toBeChecked();
  await d.getByRole("button", { name: "Guardar" }).click();
  await expect(d).toBeHidden();
  expect(enviados).toEqual([{ Tipo: "G", Mes: "2026-07", Ingresos: 1853, Descuentos: [] }, { Tipo: "C", Mes: "2026-05", Ingresos: 991.67, Descuentos: [] }]);
  const resumen = page.getByRole("region", { name: "Recibido en 2026" });
  await expect(resumen).toContainText("S/ 12,924.67"); // 10,080 + 1,853 + 991.67
  await expect(resumen).toContainText("S/ 1,440.00"); // el promedio es solo del sueldo
  await resumen.getByRole("button", { name: /^Mayo de 2026/ }).click();
  await expect(page.getByRole("region", { name: "Detalle de Mayo de 2026" }).getByRole("button", { name: "Editar Mayo de 2026" })).toBeVisible();
  for (const [ancho, alto] of [[320, 700], [768, 1024], [1440, 1000]]) {
    await page.setViewportSize({ width: ancho, height: alto });
    await page.waitForTimeout(500);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({ path: `test-results/boletas-tipos-${ancho}.png`, fullPage: true });
  }
  await page.evaluate(() => document.documentElement.classList.add("dark"));
  await page.waitForTimeout(300);
  await page.screenshot({ path: "test-results/boletas-tipos-oscuro.png" });
  await page.evaluate(() => document.documentElement.classList.remove("dark"));
  await page.getByRole("heading", { name: /Gratificación/ }).getByRole("button").click();
  await page.getByRole("button", { name: "Eliminar Gratificación de julio de 2026" }).click();
  await page.getByRole("alertdialog").or(page.getByRole("dialog", { name: "¿Eliminar boleta?" })).first().getByRole("button", { name: "Eliminar" }).click();
  await expect(page.getByText("Boleta eliminada")).toBeVisible();
  expect(borrados).toEqual(["/boletas/2026-07?tipo=G"]);
  await page.getByRole("button", { name: "2025", exact: true }).click();
  await expect(page.getByRole("region", { name: "Recibido en 2025" })).toContainText("S/ 1,400.00");
});

/** Planilla de tres columnas con anticipo y vacaciones ya pagadas; datos inventados */
const planilla = (mes: string, dias = 60.00): [number, number, string][] => [
  [200, 780, `BOLETA DE PAGO ${mes}`], [80, 760, "Ingresos"], [265, 760, "Descuentos"], [425, 760, "Aportes Empleador"],
  [20, 740, "Sueldo Basico"], [150, 740, "2,700.00"], [210, 740, "AFP Aporte Obligatorio"], [345, 740, "306.99"], [400, 740, "EsSalud"], [540, 740, "243.00"],
  [210, 720, "Tardanza"], [350, 720, "15.50"], [210, 700, "Anticipo salarial"], [345, 700, "700.00"], [210, 680, "Pago de vacaciones"], [345, 680, "450.25"], [210, 660, "Inasistencia"], [350, 660, dias.toFixed(2)],
  [20, 640, "Total Ingresos"], [150, 640, "2,700.00"], [210, 640, "Total Dsctos."], [340, 640, "1,532.74"], [210, 620, "Neto a Pagar"], [340, 620, "1,167.26"],
];

for (const ancho of [320, 1280])
  test(`boleta con anticipos a ${ancho}: ingreso neto, pago final y sin duplicar depositos`, async ({ page }) => {
    await page.clock.setSystemTime(new Date(2026, 10, 30, 10));
    await page.setViewportSize({ width: ancho, height: 900 });
    await conSesion(page);
    let guardada: { Descuentos: object[] } | null = null;
    await page.route("**/api/transacciones", (r) => r.fulfill({ json: [{ ...tx(7, sueldo, 700, "ABONO HABERES"), Fecha: "2026-11-15T00:00:00.000Z" }] }));
    await page.route("**/api/boletas", (r) => {
      if (r.request().method() === "PUT") guardada = r.request().postDataJSON();
      return r.fulfill({ json: guardada ? [{ ...guardada, Tipo: "M", Neto: 2317.51, TransaccionId: null }] : [] });
    });
    await page.goto("/boletas");
    await page.getByRole("button", { name: "Subir boleta" }).click();
    await page.getByLabel("Elegir archivo PDF").setInputFiles(pdf(planilla("NOVIEMBRE 2026")));
    const d = page.getByRole("dialog", { name: "Revise su boleta" });
    await expect(d).toContainText(/Ingreso neto del mes\s*S\/.2,317\.51/);
    await expect(d).toContainText(/Pago final, sin lo ya recibido\s*S\/.1,167\.26/);
    await expect(d.getByLabel("Nombre del adelanto 1")).toHaveValue("Anticipo de sueldo");
    await expect(d.getByLabel("Nombre del adelanto 2")).toHaveValue("Adelanto de vacaciones");
    // El anticipo ya esta en sus ingresos; los otros dos se proponen
    await expect(d.getByLabel(/Registrar S\/.700\.00/)).not.toBeChecked();
    await expect(d).toContainText("Ya tiene S/ 700.00 como ingreso");
    await expect(d.getByLabel(/Registrar S\/.450\.25/)).toBeChecked();
    await expect(d.getByLabel(/Registrar S\/.1,167\.26 del pago final/)).toBeChecked();
    await page.waitForTimeout(300);
    await page.screenshot({ path: `test-results/boleta-anticipos-${ancho}.png` });
    // Si no suma lo que dice la boleta, no se guarda
    await d.getByLabel("Monto del adelanto 2").fill("400");
    await expect(d).toContainText("Su boleta dice S/ 1,167.26 y aquí suma S/ 1,217.51");
    await expect(d.getByRole("button", { name: "Guardar" })).toBeDisabled();
    await d.getByLabel("Monto del adelanto 2").fill("450.25");
    await d.getByRole("button", { name: "Guardar" }).click();
    await expect(d).toBeHidden();
    expect(guardada).toEqual({
      Mes: "2026-11", Ingresos: 2700, FechaIngreso: "2026-11-30",
      Descuentos: [{ Nombre: "AFP aporte", Monto: 306.99 }, { Nombre: "Tardanzas", Monto: 15.50 }, { Nombre: "Faltas", Monto: 60.00 }, { Nombre: "Anticipo de sueldo", Monto: 700, Adelanto: true }, { Nombre: "Adelanto de vacaciones", Monto: 450.25, Adelanto: true, Fecha: "2026-11-15" }],
    });
    const como = page.getByRole("region", { name: "Cómo lo recibió" });
    await expect(como.getByRole("listitem")).toHaveText([/Anticipo de sueldo.*En sus ingresos el.*700\.00/, /Adelanto de vacaciones.*450\.25/, /Pago final.*1,167\.26/]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    await page.waitForTimeout(500);
    await page.screenshot({ path: `test-results/boleta-anticipos-detalle-${ancho}.png`, fullPage: true });
  });

for (const ancho of [320, 1280])
  test(`varias boletas a la vez a ${ancho}: junta repetidas y revisa solo la que no cuadra`, async ({ page }) => {
    await page.clock.setSystemTime(new Date(2026, 11, 29, 10));
    await page.setViewportSize({ width: ancho, height: 800 });
    await conSesion(page);
    const lista: { Mes: string }[] = [];
    await page.route("**/api/boletas", (r) => {
      if (r.request().method() === "PUT") lista.push({ ...r.request().postDataJSON(), Neto: 2317.51, TransaccionId: null });
      return r.fulfill({ json: [...lista].sort((a, b) => b.Mes.localeCompare(a.Mes)) });
    });
    await page.goto("/boletas");
    await page.getByRole("button", { name: "Subir boleta" }).click();
    const archivo = (name: string, buffer: Buffer) => ({ name, mimeType: "application/pdf", buffer });
    await page.getByLabel("Elegir archivo PDF").setInputFiles([
      archivo("a.pdf", pdf(planilla("SETIEMBRE 2026")).buffer), archivo("b.pdf", pdf(planilla("OCTUBRE 2026")).buffer), archivo("b (1).pdf", pdf(planilla("OCTUBRE 2026")).buffer),
      archivo("c.pdf", pdf(planilla("NOVIEMBRE 2026", 20)).buffer), archivo("roto.pdf", Buffer.from("no es un pdf")),
    ]);
    const v = page.getByRole("dialog", { name: "Revise sus boletas" });
    await expect(v).toContainText("3 boletas, sin contar 1 repetida");
    await expect(v.getByRole("listitem")).toHaveText([/Noviembre de 2026.*Revisar.*S\/.40\.00 que no se pudo identificar/, /Octubre de 2026.*Cuadra.*2,317\.51/, /Setiembre de 2026.*Cuadra|Septiembre de 2026.*Cuadra/, /roto\.pdf.*no es un PDF válido/]);
    await page.waitForTimeout(300);
    await page.screenshot({ path: `test-results/boletas-varias-${ancho}.png` });
    await v.getByRole("button", { name: "Guardar 2 boletas" }).click();
    await expect(v.getByText("Ya guardada")).toHaveCount(2);
    expect(lista).toHaveLength(2);
    await v.getByRole("button", { name: "Revisar Noviembre de 2026" }).click();
    const d = page.getByRole("dialog", { name: "Revise su boleta" });
    await expect(d.getByRole("button", { name: "Guardar" })).toBeDisabled();
    const nombres = d.getByLabel(/^Nombre del descuento/);
    await nombres.last().fill("Uniforme");
    await d.getByRole("button", { name: "Guardar" }).click();
    await expect(d).toBeHidden();
    await expect(v.getByRole("listitem")).toHaveCount(3);
    await v.getByRole("button", { name: "Cerrar" }).first().click();
    await expect(page.getByRole("list", { name: "Boletas de 2026" }).getByRole("heading", { name: /de 2026/ })).toHaveCount(3);
    expect(lista.every((b) => !("FechaIngreso" in b))).toBe(true); // los meses pasados no crean ingresos solos
  });

test("la boleta del mes registra el sueldo sola, sin duplicarlo", async ({ page }) => {
  await conSesion(page);
  const mes = hoy.slice(0, 7);
  const canasta = { Nombre: "Canasta navideña", Monto: 100 };
  const afp = { Nombre: "AFP aporte", Monto: 227.4 };
  let boletas: object[] = [{ Mes: mes, Ingresos: 2100, Descuentos: [canasta, afp], Neto: 1772.6, TransaccionId: null }];
  let lista: object[] = [tx(2, casa, 120, "Internet")];
  const enviados: { FechaIngreso?: string }[] = [];
  await page.route("**/api/transacciones", (r) => r.fulfill({ json: lista }));
  await page.route("**/api/plan-mensual", (r) => r.fulfill({ json: { Sueldo: 2000, Descuentos: [], IngresoMes: null, Boleta: 1772.6, Ingreso: 1772.6, Gasto: null } }));
  await page.route("**/api/boletas", (r) => {
    if (r.request().method() === "PUT") {
      enviados.push(r.request().postDataJSON());
      lista = [tx(50, sueldo, 1772.6, "Sueldo según boleta"), ...lista];
      boletas = [{ ...boletas[0], TransaccionId: 50 }];
    }
    return r.fulfill({ json: boletas });
  });
  await page.goto("/boletas");
  await page.getByRole("button", { name: "Registrar como ingreso" }).click();
  const d = page.getByRole("dialog");
  await expect(d.getByLabel(/Registrar el neto/)).toBeChecked(); // propuesto sin pedirlo
  await expect(d.getByLabel("Fecha del depósito")).toHaveValue(hoy);
  await page.waitForTimeout(300);
  await d.getByRole("button", { name: "Guardar" }).scrollIntoViewIfNeeded();
  await page.screenshot({ path: "test-results/boleta-ingreso.png" });
  await d.getByRole("button", { name: "Guardar" }).click();
  await expect(d).toBeHidden();
  expect(enviados).toEqual([{ Mes: mes, Ingresos: 2100, Descuentos: [canasta, afp], FechaIngreso: hoy }]);
  await expect(page.getByText("Registrado como ingreso el")).toBeVisible();
  await expect(page.getByRole("button", { name: "Registrar como ingreso" })).toBeHidden();
  await page.waitForTimeout(300);
  await page.screenshot({ path: "test-results/boleta-registrada.png" });
  await page.getByRole("button", { name: "Usar también los próximos meses" }).click();
  await expect(d.getByLabel(/Sueldo mensual/)).toHaveValue("2000"); // sin la canasta
  await expect(d.getByLabel("Monto del descuento 1")).toHaveValue("227.4");
  await expect(d).toContainText("se usa su boleta");
  await page.goto("/transacciones");
  const plan = page.getByRole("region", { name: "Plan del mes" });
  await expect(plan).toContainText("de S/ 1,772.60 que espera recibir");
  await expect(plan).toContainText("100 %");
  await expect(plan).toContainText("S/ 1,652.60");
  await page.waitForTimeout(400);
  await page.screenshot({ path: "test-results/boleta-transacciones.png" });
  // Con un sueldo escrito a mano no propone otro
  boletas = [{ ...boletas[0], TransaccionId: null }];
  await page.goto("/boletas");
  await page.getByRole("button", { name: "Registrar como ingreso" }).click();
  await expect(d.getByLabel(/Registrar el neto/)).not.toBeChecked();
  await expect(d).toContainText("Ya tiene S/ 1,772.60 como Sueldo en este mes");
});

test("notificaciones: contador, abrir y marcar como leidas", async ({ page }) => {
  await conSesion(page);
  await page.route("**/api/plan-mensual", (r) => r.fulfill({ json: { Ingreso: 5000, Gasto: 1500 } }));
  await page.route("**/api/tarjetas", (r) => r.fulfill({ json: [{ ...(DATOS.tarjetas as object[])[3], DiaPago: Number(hoy.slice(8)) }] }));
  await page.route("**/api/metas-ahorro", (r) => r.fulfill({ json: [{ Id: 1, Nombre: "Laptop", MontoObjetivo: 4000, MontoActual: 4000, FechaLimite: null, Progreso: 100 }] }));
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/notificaciones");
  const enlace = page.locator("[data-slot=sidebar-footer]").getByRole("button", { name: /Notificaciones/ });
  await expect(enlace).toContainText("3");
  await expect(page.getByText("Superó su límite del mes")).toBeVisible();
  await expect(page.getByText("Su tarjeta vence hoy")).toBeVisible();
  await page.waitForTimeout(500);
  await page.screenshot({ path: "test-results/avisos-1280.png" });
  await page.getByRole("link", { name: /Superó su límite/ }).click();
  await expect(page).toHaveURL(/\/transacciones$/);
  await expect(enlace).toContainText("2");
  await page.setViewportSize({ width: 375, height: 812 });
  // En el celular el panel no desborda y desde ahi se llega a la lista completa
  await page.getByRole("main").getByRole("button", { name: /Notificaciones/ }).click();
  await page.waitForTimeout(300);
  await page.screenshot({ path: "test-results/campana-375.png" });
  await page.evaluate(() => { const c = JSON.parse(localStorage.getItem("cf_ui")!); c.state.avisosLeidos = []; localStorage.setItem("cf_ui", JSON.stringify(c)); });
  await page.goto("/notificaciones");
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  await page.screenshot({ path: "test-results/avisos-375.png" });
  await page.getByRole("button", { name: "Marcar todas como leídas" }).click();
  await expect(page.getByText("Está al día")).toBeVisible();
  await page.reload();
  await expect(page.getByRole("region", { name: "Leídas" }).getByRole("listitem")).toHaveCount(3);
  await oscurecer(page);
  await page.waitForTimeout(300);
  await expect(page.locator("main div:has(> div > header h1)").last()).toHaveCSS("opacity", "1"); // termino de entrar
  await page.screenshot({ path: "test-results/avisos-oscuro.png" });
});

test("la campanilla suena una vez por aviso nuevo y se puede apagar", async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as unknown as { notas: number; AudioContext: unknown };
    w.notas = 0;
    const nodo = { connect: (x: unknown) => x, gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} } };
    w.AudioContext = class {
      state = "suspended"; currentTime = 0; destination = {};
      resume() { if (!navigator.userActivation.hasBeenActive) return new Promise(() => {}); this.state = "running"; return Promise.resolve(); }
      createGain() { return nodo; }
      createOscillator() { return { ...nodo, frequency: {}, start: () => w.notas++, stop() {} }; }
    };
  });
  await conSesion(page);
  let gasto = 5000;
  await page.route("**/api/plan-mensual", (r) => r.fulfill({ json: { Ingreso: 9000, Gasto: gasto } }));
  await page.route("**/api/tarjetas", (r) => r.fulfill({ json: [] }));
  const notas = () => page.evaluate(() => (window as unknown as { notas: number }).notas);
  await page.goto("/notificaciones");
  await expect(page.getByText("Sin avisos.")).toBeVisible();
  await page.waitForTimeout(1200);
  expect(await notas()).toBe(0); // sin avisos no suena
  gasto = 1000;
  await page.reload();
  await expect(page.getByText("Superó su límite del mes")).toBeVisible();
  await page.waitForTimeout(1200);
  await page.getByRole("heading", { name: "Notificaciones" }).click(); // el navegador exige tocar la pagina
  await expect.poll(notas).toBe(2);
  await page.reload();
  await expect(page.getByText("Superó su límite del mes")).toBeVisible();
  await page.waitForTimeout(1200);
  await page.getByRole("heading", { name: "Notificaciones" }).click();
  await page.waitForTimeout(200);
  expect(await notas()).toBe(0); // el mismo aviso no repite
  await page.getByRole("button", { name: "Sonido activado" }).click();
  await page.getByRole("button", { name: "Sonido apagado" }).click();
  await expect.poll(notas).toBe(2); // al activarlo se escucha una muestra
  await page.getByRole("button", { name: "Sonido activado" }).click();
  await page.evaluate(() => { const c = JSON.parse(localStorage.getItem("cf_ui")!); c.state.avisosSonados = []; localStorage.setItem("cf_ui", JSON.stringify(c)); });
  await page.reload();
  await expect(page.getByRole("button", { name: "Sonido apagado" })).toBeVisible();
  await page.waitForTimeout(1200);
  await page.getByRole("heading", { name: "Notificaciones" }).click();
  await page.waitForTimeout(200);
  expect(await notas()).toBe(0); // apagado
});

test("la campana abre su panel sin cambiar de pantalla y al cerrarlo quedan leidas", async ({ page }) => {
  await conSesion(page);
  await page.route("**/api/plan-mensual", (r) => r.fulfill({ json: { Ingreso: 5000, Gasto: 1500 } }));
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/ahorros");
  const campana = page.locator("[data-slot=sidebar-footer]").getByRole("button", { name: /Notificaciones/ });
  await expect(campana).toHaveAccessibleName(/sin leer/);
  await campana.click();
  const panel = page.getByRole("dialog", { name: "Notificaciones" });
  await expect(panel).toContainText("Superó su límite del mes");
  await expect(page).toHaveURL(/\/ahorros$/);
  await page.waitForTimeout(300);
  await page.screenshot({ path: "test-results/campana-1280.png" });
  await page.keyboard.press("Escape");
  await expect(panel).toBeHidden();
  await expect(campana).toHaveAccessibleName("Notificaciones");
  await campana.click();
  await panel.getByRole("link", { name: /Superó su límite/ }).click();
  await expect(page).toHaveURL(/\/transacciones$/);
  await expect(panel).toBeHidden();
  await campana.click();
  await panel.getByRole("link", { name: "Ver todas" }).click();
  await expect(page).toHaveURL(/\/notificaciones$/);
  await expect(campana).toHaveCSS("color", "rgb(0, 0, 0)"); // ya no queda en negro con icono blanco
});

test("si faltan las columnas del plan, la app sigue funcionando", async ({ page }) => {
  await conSesion(page);
  await page.route("**/api/plan-mensual", (r) => r.fulfill({ status: 500, json: { message: "Internal server error" } }));
  await page.goto("/transacciones");
  await expect(page.getByText("Alquiler")).toBeVisible();
  await expect(page.getByRole("region", { name: "Plan del mes" })).toContainText("Gastado este mes");
  await page.goto("/perfil");
  await expect(page.getByText("No disponible por ahora. Intente más tarde.")).toBeVisible({ timeout: 15000 });
  await expect(page.getByRole("dialog")).toBeHidden();
});

test("si el servidor falla al guardar, avisa y no se pierde lo escrito", async ({ page }) => {
  await conSesion(page);
  let falla = true;
  await page.route("**/api/metas-ahorro", (r) => (r.request().method() === "POST" && falla ? r.fulfill({ status: 500, json: { message: "Internal server error" } }) : r.fallback()));
  await page.goto("/ahorros");
  await page.getByRole("button", { name: "Nueva meta" }).first().click();
  const d = page.getByRole("dialog");
  await d.getByLabel("Nombre").fill("Viaje");
  await d.getByLabel(/Monto objetivo|Cuánto/).first().fill("900");
  await d.locator("button[type=submit]").click();
  await expect(page.getByText("El servidor tuvo un problema. Espere un momento e intente otra vez.")).toBeVisible();
  await expect(d.getByLabel("Nombre")).toHaveValue("Viaje");
  falla = false;
  await d.locator("button[type=submit]").click();
  await expect(d).toBeHidden();
});

test("si no se pueden leer los movimientos, no dice que esta al dia y se puede reintentar", async ({ page }) => {
  await conSesion(page);
  let falla = true;
  for (const ruta of ["transacciones", "tarjetas"]) await page.route(`**/api/${ruta}`, (r) => (falla ? r.fulfill({ status: 500, json: { message: "Internal server error" } }) : r.fallback()));
  await page.goto("/notificaciones");
  const reintentar = page.getByRole("main").getByRole("button", { name: "Reintentar" });
  await expect(reintentar).toBeVisible({ timeout: 15000 });
  await expect(page.getByText("Está al día")).toHaveCount(0);
  await page.goto("/reportes");
  await expect(reintentar).toBeVisible({ timeout: 15000 });
  await expect(page.getByText(/movimientos? en el periodo/)).toHaveCount(0);
  falla = false;
  await reintentar.click();
  await expect(page.getByText(/movimientos? en el periodo/)).toBeVisible();
});

test("avisos por correo: se activan en Perfil y muestran los fallos", async ({ page }) => {
  await conSesion(page);
  let estado = { Activo: false, Disponible: false, Correo: "demo@ejemplo.test" };
  let falla = true;
  await page.route("**/api/correo-avisos", (r) => {
    if (r.request().method() === "PUT") {
      if (falla) return r.fulfill({ status: 502, json: { message: "No se pudo enviar el correo de prueba." } });
      estado = { ...estado, Activo: r.request().postDataJSON().Activo };
    }
    return r.fulfill({ json: estado });
  });
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/perfil?ver=conexiones");
  const interruptor = page.getByRole("switch", { name: "Avisos por correo" });
  await expect(page.getByText("No disponible por ahora.").first()).toBeVisible();
  await expect(interruptor).toHaveCount(0);
  await expect(page.getByText(/SMTP|\.env/)).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  await page.setViewportSize({ width: 1600, height: 900 });
  await page.waitForTimeout(400);
  await page.screenshot({ path: "test-results/perfil-pasos.png" });
  await page.setViewportSize({ width: 375, height: 812 });
  estado.Disponible = true;
  await page.reload();
  await interruptor.click();
  await expect(page.getByText("No se pudo enviar el correo de prueba.")).toBeVisible();
  await expect(interruptor).not.toBeChecked();
  falla = false;
  await interruptor.click();
  await expect(interruptor).toBeChecked();
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  await page.screenshot({ path: "test-results/correo-375.png" });
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.waitForTimeout(400);
  await page.screenshot({ path: "test-results/correo-1280.png" });
});

test("con menos movimiento en el equipo no hay animaciones", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await conSesion(page);
  await page.goto("/transacciones");
  await expect(page.locator("tbody tr").first()).toHaveCSS("animation-name", "none");
});

test("borrar la descripcion la envia vacia", async ({ page }) => {
  await conSesion(page);
  await page.goto("/transacciones");
  await page.getByRole("button", { name: "Editar Vivienda" }).click();
  await page.getByLabel("Descripción (opcional)").fill("");
  const envio = page.waitForRequest((r) => r.method() === "PATCH" && r.url().endsWith("/api/transacciones/2"));
  await page.getByRole("button", { name: "Guardar" }).click();
  expect((await envio).postDataJSON()).toMatchObject({ Descripcion: "", Monto: 1200 });
});

test("el abono envia solo el monto abonado", async ({ page }) => {
  await conSesion(page);
  await page.goto("/ahorros");
  await page.getByRole("button", { name: "Abonar" }).click();
  await page.getByLabel("Monto a abonar").fill("50.25");
  await page.waitForTimeout(300);
  await page.screenshot({ path: "test-results/abono.png" });
  const envio = page.waitForRequest((r) => r.method() === "POST" && r.url().endsWith("/api/metas-ahorro/1/abonos"));
  await page.getByRole("dialog").getByRole("button", { name: "Abonar" }).click();
  expect((await envio).postDataJSON()).toEqual({ Monto: 50.25 });
});

test("banco y alias se escogen de una lista y completan la marca", async ({ page }) => {
  await conSesion(page);
  await page.goto("/tarjetas");
  await page.getByRole("button", { name: "Agregar tarjeta" }).click();
  const banco = page.getByLabel("Banco");
  await banco.click();
  await page.waitForTimeout(300);
  await page.screenshot({ path: "test-results/bancos-ventana.png" });
  await page.keyboard.press("Escape"); // cierra la lista, no la ventana
  await expect(page.getByRole("listbox")).toBeHidden();
  await banco.click();
  await expect(page.getByRole("listbox").getByRole("option")).toHaveCount(12);
  await banco.fill("inter");
  await expect(page.getByRole("listbox").getByRole("option")).toHaveText(["Interbank"]);
  await page.getByRole("listbox").getByRole("option", { name: "Interbank" }).click();
  const alias = page.getByLabel("Alias");
  await expect(alias).toBeFocused();
  await alias.fill("amex g");
  await page.waitForTimeout(200);
  await page.screenshot({ path: "test-results/alias-lista.png" });
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter"); // elige sin enviar el formulario
  await expect(alias).toHaveValue("AMEX GOLD");
  await expect(page.getByLabel("Marca (opcional)")).toHaveValue("AMEX");
  await expect(page.getByLabel("Tipo")).toHaveValue("C");
  await page.getByLabel("Tipo").selectOption("D");
  await alias.fill("");
  await expect(page.getByRole("listbox").getByRole("option").first()).toHaveText("BENEFITDébito"); // primero las de su tipo
  await page.getByLabel("Tipo").selectOption("C");
  await alias.click();
  await page.getByRole("listbox").getByRole("option", { name: "BENEFIT Débito", exact: true }).click();
  await expect(page.getByLabel("Tipo")).toHaveValue("D");
  await expect(page.getByLabel("Marca (opcional)")).toHaveValue("VISA");
  await alias.fill("Mi tarjeta propia"); // tambien acepta un texto libre
  await expect(page.getByRole("listbox").getByRole("option")).toHaveCount(0);
});

test("el perfil se abre desde el usuario y el menu dice Inicio", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await conSesion(page);
  await page.goto("/");
  const menu = page.getByRole("navigation", { name: "Módulos" });
  await expect(menu.getByRole("link")).toHaveText(["Inicio", "Wallet", "Transacciones", "Metas de Ahorro", "Mis Boletas", "Reportes"]);
  await page.getByRole("button", { name: /^Menú de/ }).click();
  await page.getByRole("menuitem", { name: "Mi perfil" }).click();
  await expect(page).toHaveURL(/\/perfil$/);
});

test("cada tarjeta BCP muestra su propio diseño", async ({ page }) => {
  await conSesion(page);
  const base = (DATOS.tarjetas as object[])[2];
  const alias = ["LATAM PASS GOLD", "QORE", "LIGHT", "IO"];
  await page.route("**/api/tarjetas", (r) => r.fulfill({ json: alias.map((Alias, i) => ({ ...base, Id: i + 1, Alias, Ultimos4: `000${i}` })) }));
  await page.goto("/tarjetas");
  const pila = page.locator("main button[aria-pressed]");
  await expect(pila).toHaveCount(4);
  const fondos = await pila.evaluateAll((l) => l.map((b) => getComputedStyle(b).backgroundImage));
  expect(new Set(fondos).size).toBe(4);
  for (const n of ["3", "2", "1", "0"]) {
    await page.locator("main button[aria-pressed]", { hasText: `000${n}` }).click({ position: { x: 40, y: 20 } });
    await page.waitForTimeout(350);
    await page.locator("main button[aria-pressed]").first().locator("..").screenshot({ path: `test-results/bcp-${n}.png` });
  }
});

test("corrige lo ahorrado y envia solo lo que cambio", async ({ page }) => {
  await conSesion(page);
  await page.goto("/ahorros");
  await page.getByRole("button", { name: "Editar Laptop" }).click();
  const d = page.getByRole("dialog");
  await expect(d.getByLabel("Nombre")).toHaveValue("Laptop");
  await expect(d.getByLabel("Total ahorrado")).toHaveValue("1500");
  await d.getByLabel("Total ahorrado").fill("80.50");
  await page.waitForTimeout(300);
  await page.screenshot({ path: "test-results/meta-editar.png" });
  const envio = page.waitForRequest((r) => r.method() === "PATCH" && r.url().endsWith("/api/metas-ahorro/1"));
  await d.getByRole("button", { name: "Guardar" }).click();
  expect((await envio).postDataJSON()).toEqual({ MontoActual: 80.5 });
  await expect(d).toBeHidden();
  // Si aun no ahorro nada, el campo vacio vale cero
  await page.getByRole("button", { name: "Editar Laptop" }).click();
  await d.getByLabel("Total ahorrado").fill("");
  const vacio = page.waitForRequest((r) => r.method() === "PATCH");
  await d.getByRole("button", { name: "Guardar" }).click();
  expect((await vacio).postDataJSON()).toEqual({ MontoActual: 0 });
  await expect(d).toBeHidden();
  await page.getByRole("button", { name: "Nueva meta" }).click(); // no conserva la anterior
  await expect(d.getByLabel("Nombre")).toHaveValue("");
});

test("el balance del inicio es solo del periodo elegido", async ({ page }) => {
  await conSesion(page);
  const antiguo = { ...tx(9, sueldo, 1000, "Antiguo"), Fecha: "2020-01-15T05:00:00.000Z" };
  await page.route("**/api/transacciones", (r) => r.fulfill({ json: [...(DATOS.transacciones as object[]), antiguo] }));
  await page.goto("/");
  // El balance es solo del periodo: lo de antes no lo cambia
  const resumen = page.getByRole("region", { name: "Resumen del periodo" });
  await expect(resumen).toContainText(/Balance del mes\s*S\/.2,913\.60/);
  await expect(resumen).not.toContainText("3,913.60");
});

test("en modo oscuro el icono activo contrasta con su fondo", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await conSesion(page);
  await page.goto("/");
  await oscurecer(page);
  const icono = page.getByRole("navigation", { name: "Navegacion principal" }).locator('a[aria-current="page"] > span');
  await expect(icono).toHaveCSS("background-color", "rgb(36, 39, 45)");
  await expect(icono).toHaveCSS("color", "rgb(245, 245, 247)");
});

test("sin desbordes en varios anchos, en claro y oscuro", async ({ page }) => {
  await conSesion(page);
  await page.goto("/");
  for (const tema of ["claro", "oscuro"]) {
    for (const ancho of [320, 390, 768, 1024, 1440, 1920]) {
      await page.setViewportSize({ width: ancho, height: 945 });
      await expect(page.getByRole("heading", { name: "Resumen financiero" })).toBeVisible();
      await page.waitForTimeout(350);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), `${tema} ${ancho}`).toBeLessThanOrEqual(0);
      await page.screenshot({ path: `test-results/${tema}-${ancho}.png` });
    }
    if (tema === "claro") await oscurecer(page);
  }
});

test("las ventanas no se cierran al hacer clic afuera; si con Escape, la X y Cancelar", async ({ page }) => {
  test.setTimeout(60_000); // abre diez ventanas
  await conSesion(page);
  await page.setViewportSize({ width: 1280, height: 800 });
  const d = page.getByRole("dialog");
  for (const [ruta, boton] of [["/transacciones", "Nueva transacción"], ["/transacciones", "Fijar ingreso y gasto"], ["/ahorros", "Nueva meta"], ["/ahorros", "Editar Laptop"], ["/tarjetas", "Agregar tarjeta"], ["/tarjetas", "Importar estado de cuenta"], ["/", "Nuevo registro"], ["/", "Depositar en Laptop"]]) {
    await page.goto(ruta);
    await page.getByRole("button", { name: boton }).first().click();
    await expect(d, boton).toBeVisible();
    await page.waitForTimeout(250);
    await page.mouse.click(8, 400);
    await page.mouse.click(1270, 790);
    await page.waitForTimeout(250);
    await expect(d, boton).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(d, boton).toBeHidden();
  }
  await page.goto("/tarjetas");
  for (const cerrar of ["Cerrar", "Cancelar"]) {
    await page.getByRole("button", { name: "Agregar tarjeta" }).click();
    await d.getByRole("button", { name: cerrar }).click();
    await expect(d).toBeHidden();
  }
});

/* Celular chico, celular, tablet, laptop y app instalada (notch y barra de gestos). */
test("todas las pantallas caben en cada tamano y respetan el notch", async ({ page, context }) => {
  test.setTimeout(90_000);
  await conSesion(page);
  const rutas = ["/", "/tarjetas", "/transacciones", "/ahorros", "/boletas", "/reportes", "/notificaciones", "/perfil"];
  const fuera = () => page.evaluate(() => {
    const recorta = (e: Element) => { for (let p = e.parentElement; p; p = p.parentElement) if (p.matches("main, body")) return false; else if (getComputedStyle(p).overflowX !== "visible") return true; return false; };
    // Un monto nunca se corta con "..." ni se parte en dos lineas
    const montos = [...document.querySelectorAll<HTMLElement>("main *")].filter((e) => {
      if (e.children.length || e.closest(".sr-only, svg") || !/^[+-]?S\/\s?-?[\d,.]+$/.test(e.textContent ?? "") || !e.offsetWidth) return false;
      const texto = document.createRange();
      texto.selectNodeContents(e);
      const lineas = new Set([...texto.getClientRects()].map((r) => Math.round(r.top))).size;
      return lineas > 1 || (getComputedStyle(e).display !== "inline" && e.scrollWidth > e.clientWidth + 1);
    }).map((e) => `monto cortado: ${e.textContent}`);
    montos.push(...[...document.querySelectorAll<HTMLElement>("main button, main a")].filter((e) => e.offsetWidth && [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim()) && e.scrollWidth > e.clientWidth + 1).map((e) => `boton: ${e.textContent}`));
    return [...montos, ...[...document.querySelectorAll("main *")].filter((e) => {
      const r = e.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && (r.right > innerWidth + 1 || r.left < -1) && !e.closest("svg, .sr-only") && !recorta(e);
    }).map((e) => `${e.tagName}.${e.className}`.slice(0, 90))].slice(0, 3);
  });
  const fallas: string[] = [];
  for (const ruta of rutas) {
    await page.goto(ruta);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    for (const [ancho, alto] of [[320, 640], [390, 844], [768, 1024], [1024, 768], [1280, 800], [1536, 864]]) {
      await page.setViewportSize({ width: ancho, height: alto });
      await page.waitForTimeout(250);
      let mal = await fuera();
      if (mal.length) { await page.waitForTimeout(500); mal = await fuera(); } // el menu termina de acomodarse
      if (mal.length) fallas.push(`${ruta} ${ancho}: ${mal.join(" | ")}`);
      if (["/", "/tarjetas"].includes(ruta)) await page.screenshot({ path: `test-results/tamano-${ruta.slice(1) || "inicio"}-${ancho}.png`, fullPage: true });
    }
  }
  expect(fallas).toEqual([]);
  // iPhone instalado: 47 px de notch y 34 de barra de gestos
  const cdp = await context.newCDPSession(page);
  await cdp.send("Emulation.setSafeAreaInsetsOverride" as never, { insets: { top: 47, bottom: 34, left: 0, right: 0 } } as never);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/tarjetas");
  const nav = (await page.getByRole("navigation", { name: "Navegacion principal" }).boundingBox())!;
  expect([nav.x, nav.width, nav.y + nav.height]).toEqual([0, 390, 844]); // pegado al borde, sin hueco debajo
  const opcion = (await page.getByRole("navigation", { name: "Navegacion principal" }).getByRole("link").first().boundingBox())!;
  expect(opcion.y + opcion.height).toBeLessThanOrEqual(844 - 34);
  expect(opcion.height).toBeGreaterThanOrEqual(44);
  expect((await page.getByRole("button", { name: /^Notificaciones/ }).filter({ visible: true }).boundingBox())!.y).toBeGreaterThanOrEqual(47);
  await page.waitForTimeout(400);
  await page.screenshot({ path: "test-results/pwa-iphone.png" });
  await page.evaluate(() => document.documentElement.classList.add("dark")); await page.waitForTimeout(400);
  await page.screenshot({ path: "test-results/pwa-iphone-oscuro.png" });
  await page.evaluate(() => document.documentElement.classList.remove("dark"));
  // El ultimo boton no queda tapado por la barra
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  const ultimo = (await page.getByRole("button", { name: /^Eliminar/ }).boundingBox())!;
  expect(ultimo.y + ultimo.height).toBeLessThanOrEqual(nav.y);
  await page.getByRole("button", { name: /^Más opciones/ }).click();
  await page.waitForTimeout(400);
  await page.screenshot({ path: "test-results/pwa-menu.png" });
});

test("reportes: una categoria donde le devolvieron mas de lo gastado no deforma los graficos", async ({ page }) => {
  const errores: string[] = [];
  page.on("pageerror", (e) => errores.push(e.message));
  page.on("console", (m) => m.type() === "error" && errores.push(m.text()));
  await conSesion(page);
  // Solo hoy: Vivienda 100 y Alimentacion 60 - 90 = -30
  const lista = [tx(1, casa, 100, "Luz"), tx(2, comida, 60, "Cena"), tx(3, comida, -90, "TE PAGO ANA")];
  await page.route("**/api/transacciones", (r) => r.fulfill({ json: lista }));
  await page.goto("/reportes");
  const circulo = page.locator("svg circle[pathLength='100']");
  await expect(circulo).toHaveCount(1); // solo la que tiene tamaño, y llena la vuelta
  await expect.poll(() => circulo.evaluate((c) => getComputedStyle(c).strokeDasharray)).toMatch(/^100(px)?, 100/);
  await expect(page.getByRole("button", { name: /Alimentacion.*-.*30\.00/ })).toBeVisible();
  await page.screenshot({ path: "test-results/reportes-devolucion.png", fullPage: true });
  // Un dia que quedo en negativo muestra su monto
  await page.unroute("**/api/transacciones");
  await page.route("**/api/transacciones", (r) => r.fulfill({ json: lista.slice(1) }));
  await page.reload();
  await expect(page.getByRole("button", { name: new RegExp(`${Number(hoy.slice(8))}.*-.*30\\.00`) }).first()).toContainText("30");
  await expect(circulo).toHaveCount(0);
  await page.screenshot({ path: "test-results/reportes-solo-devolucion.png", fullPage: true });
  expect(errores).toEqual([]);
});

test("wallet: con cuotas tambien se ve lo gastado en los meses pasados", async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 11, 30, 10));
  await conSesion(page);
  const gasto = (Id: number, Fecha: string, Monto: number, Descripcion = "TIENDA") => ({ ...tx(Id, comida, Monto, Descripcion), TarjetaId: 3, Fecha: `${Fecha}T00:00:00.000Z` });
  const lista = [gasto(1, "2026-05-10", 500), gasto(2, "2026-06-10", 1000), gasto(3, "2026-07-31", 2900), gasto(4, "2026-08-01", 2800), gasto(5, "2026-10-28", 150), gasto(6, "2026-11-20", 1200.4), gasto(7, "2026-11-20", 80.5, "TIENDA A 05/12"), gasto(8, "2026-12-29", 58), gasto(9, "2026-07-05", 900, "PAGO BANCA MOVIL")];
  await page.route("**/api/transacciones", (r) => r.fulfill({ json: lista }));
  await page.goto("/tarjetas?tarjeta=3");
  const meses = page.getByRole("region", { name: "Gasto por mes" });
  await expect(page.getByRole("region", { name: "Compras en cuotas" })).toBeVisible();
  await expect(meses.getByRole("listitem")).toHaveText([/^500\.00May/i, /^1,000\.00Jun/i, /^2,900\.00Jul/i, /^2,800\.00Ago/i, /^0\.00Se[tp]/i, /^150\.00Oct/i, /^1,280\.90Nov/i, /^138\.50Dic/i]); // 58 + la cuota 6/12 por cargar
  await expect(meses.getByRole("button").last()).toHaveAttribute("title", /incluye S\/.80\.50 en cuotas por cargar/);
  await expect(meses).toContainText(/desde el 10.may/);
  for (const [ancho, alto] of [[320, 800], [768, 1024], [1280, 800], [1920, 945]]) {
    await page.setViewportSize({ width: ancho, height: alto });
    await page.waitForTimeout(500);
    if (ancho === 1920) { // las cuotas, a la derecha de los movimientos
      const caja = async (name: string) => (await page.getByRole("region", { name }).boundingBox())!;
      const [c, m] = [await caja("Compras en cuotas"), await caja("Movimientos de la tarjeta")];
      expect(c.x).toBeGreaterThan(m.x + m.width);
      expect(Math.abs(c.y - m.y)).toBeLessThan(2);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    await meses.scrollIntoViewIfNeeded();
    if (ancho === 320) await meses.screenshot({ path: "test-results/gasto-meses-320.png" });
    else await page.screenshot({ path: `test-results/gasto-meses-${ancho}.png`, fullPage: true });
  }
  // Tocar un mes muestra lo suyo; otra vez, vuelve
  const movs = page.getByRole("region", { name: "Movimientos de la tarjeta" });
  await meses.getByRole("button", { name: /Jul/ }).click();
  await expect(meses).toContainText(/S\/.2,900\.00 en julio/);
  await expect(movs).toContainText("Movimientos de julio");
  await expect(movs.getByRole("listitem")).toHaveCount(1); // sin el pago de la tarjeta
  await page.screenshot({ path: "test-results/mes-tocado.png", fullPage: true });
  await meses.getByRole("button", { name: /Jul/ }).click();
  await expect(movs).toContainText("Últimos movimientos");
  const linea = page.getByRole("region", { name: "Línea de la tarjeta" });
  const cuotas = page.getByRole("region", { name: "Compras en cuotas" });
  await expect(linea).toContainText("Le queda para usar");
  await meses.getByRole("button", { name: /Set|Sep/ }).click();
  await expect(cuotas).toContainText("No hay cuotas registradas en ese mes.");
  await meses.getByRole("button", { name: /Nov/ }).click();
  await expect(linea).toContainText(/Consumido en noviembre\s*S\/.1,280\.90.*Compras del mes\s*S\/.1,200\.40\s*Cuotas\s*S\/.80\.50/);
  await expect(linea).not.toContainText("Le queda para usar");
  await expect(cuotas).toContainText(/S\/.80\.50 en noviembre.*Cuota 5 de 12/);
  await page.waitForTimeout(500);
  await page.screenshot({ path: "test-results/mes-tocado.png", fullPage: true });
  await movs.getByRole("link", { name: "Ver los 2 en transacciones" }).click();
  await expect(page.getByRole("table").getByRole("row")).toHaveCount(3); // encabezado y sus dos gastos
  await page.goto("/tarjetas?tarjeta=3");
  // Tarjeta entregada a mitad de noviembre: empieza ahi y no pide estados anteriores
  await page.unroute("**/api/transacciones");
  await page.route("**/api/transacciones", (r) => r.fulfill({ json: lista.slice(5, 8) }));
  await page.reload();
  await expect(meses.getByRole("listitem")).toHaveText([/^1,280\.90Nov/i, /^138\.50Dic/i]);
  await expect(meses).toContainText(/desde el 20.nov/);
  // Al importar la cuota real, no se cuenta dos veces
  await page.unroute("**/api/transacciones");
  await page.route("**/api/transacciones", (r) => r.fulfill({ json: [...lista.slice(5, 8), gasto(10, "2026-12-13", 80.5, "TIENDA A 06/12")] }));
  await page.reload();
  await expect(meses.getByRole("listitem")).toHaveText([/^1,280\.90Nov/i, /^138\.50Dic/i]);
  await expect(meses.getByRole("button").last()).not.toHaveAttribute("title", /por cargar/);
});

test("wallet: al tocar un mes de la cuenta de debito salen todos sus movimientos y en que se fue", async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 11, 29, 10));
  await conSesion(page);
  const debito = { ...(DATOS.tarjetas as object[])[2], Tipo: "D", DiaCorte: null, DiaPago: null, LineaCredito: null };
  const mov = (Id: number, Descripcion: string, Monto: number, extra = {}) => ({ ...tx(Id, comida, Monto, Descripcion), TarjetaId: 3, Fecha: "2026-07-15T00:00:00.000Z", ...extra });
  await page.route("**/api/tarjetas", (r) => r.fulfill({ json: [debito] }));
  await page.route("**/api/transacciones", (r) => r.fulfill({ json: [...Array.from({ length: 60 }, (_, i) => mov(i + 1, `YAPE PERSONA ${i + 1}`, 10)), mov(70, "PLIN-PERSONA", 30), mov(71, "BODEGA", 25.5), mov(72, "TRAN.CEL.BM.", 350, { categoria: { ...comida, Id: 99, Nombre: "Otros ingresos", Tipo: "I" } })] }));
  await page.goto("/tarjetas?tarjeta=3");
  await page.getByRole("region", { name: /Gasto por mes/ }).getByRole("button", { name: /Jul/ }).click();
  const lista = page.getByRole("list", { name: "Todos los movimientos del mes" });
  await expect(lista.getByRole("listitem")).toHaveCount(63);
  await expect(page.getByRole("region", { name: "Consumo de la tarjeta" })).toContainText(/S\/.655\.50\s*Con Yape\s*S\/.600\.00\s*Con Plin\s*S\/.30\.00\s*Otras compras y pagos\s*S\/.25\.50\s*Recibido en el mes\s*S\/.350\.00/);
  for (const [ancho, alto] of [[320, 800], [1280, 800], [1920, 945]]) {
    await page.setViewportSize({ width: ancho, height: alto });
    await page.waitForTimeout(300);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    expect(await lista.evaluate((l) => l.scrollHeight > l.clientHeight)).toBe(true);
    await page.screenshot({ path: `test-results/debito-${ancho}.png`, fullPage: true });
  }
  await lista.getByText("YAPE PERSONA 60", { exact: true }).scrollIntoViewIfNeeded();
  await expect(lista.getByText("YAPE PERSONA 60", { exact: true })).toBeInViewport();
});

test("wallet: lo que saca del Wardadito, el pago y la deuda del mes quedan relacionados", async ({ page }) => {
  await conSesion(page);
  const credito = { ...(DATOS.tarjetas as object[])[2], DiaCorte: 25, DiaPago: 20 };
  const debito = { ...credito, Id: 9, Tipo: "D", Alias: "AHORROS", Ultimos4: "1234", DiaCorte: null, DiaPago: null, LineaCredito: null };
  await page.route("**/api/tarjetas", (r) => r.fulfill({ json: [credito, debito] }));
  await page.route("**/api/transacciones", (r) => r.fulfill({ json: [
    { ...tx(1, comida, 1500, "TIENDA"), TarjetaId: 3, Fecha: "2026-08-10T00:00:00.000Z" }, { ...tx(2, comida, 5, "BODEGA LUNA"), TarjetaId: 9, Fecha: "2026-08-27T00:00:00.000Z" }, { ...tx(3, comida, 9, "KIOSKO"), TarjetaId: 9, Fecha: "2026-09-01T00:00:00.000Z" }] }));
  const subir = async (tarjeta: number, textos: [number, number, string][]) => {
    await page.goto(`/tarjetas?tarjeta=${tarjeta}`);
    await page.getByRole("button", { name: "Importar estado de cuenta" }).click();
    await page.getByRole("dialog").getByLabel(/Elegir archivo PDF/).setInputFiles(pdf(textos));
  };
  const fila = (y: number, fecha: string, texto: string, cargo: string, abono = ""): [number, number, string][] => [[40, y, fecha], [120, y, texto], ...(cargo ? [[340, y, cargo] as [number, number, string]] : []), ...(abono ? [[490, y, abono] as [number, number, string]] : [])];
  // Sus gastos ya estaban registrados: volver a subir el archivo basta para relacionar los pagos
  await subir(9, [[40, 780, "DEL 01/08/26 AL 31/08/26"], [120, 750, "DESCRIPCION"], [300, 750, "CARGOS / DEBE"], [440, 750, "ABONOS / HABER"],
    ...fila(720, "10AGO", "WARDA", "300.00"), ...fila(700, "27AGO", "BODEGA LUNA", "5.00"), ...fila(680, "27AGO", "WARDA", "", "900.00"), ...fila(660, "28AGO", "PAG.T.PROP.VISA.BM", "1,000.00"), ...fila(640, "29AGO", "PAG.T.PROP.VISA.BM", "70.00")]);
  await expect(page.getByText("2 pagos de tarjeta y 2 movimientos del Wardadito", { exact: false })).toBeVisible();
  await subir(3, [[40, 780, "TARJETA **** **** **** 5520"], [40, 760, "DEL 26/07/26 AL 25/08/26"], ...fila(740, "10AGO", "TIENDA", "1,500.00"), [120, 700, "MONTO TOTAL FACTURADO"], [340, 700, "1,500.00"]]);
  const guardado = () => page.evaluate(() => JSON.stringify(JSON.parse(localStorage.getItem("cf_ui") ?? "{}").state?.estadosTarjeta ?? {}));
  await expect.poll(guardado).toContain("2026-08-25");
  await subir(3, [[40, 780, "TARJETA **** **** **** 5520"], [40, 760, "DEL 26/08/26 AL 25/09/26"], ...fila(740, "28AGO", "PAGO BANCA MOVIL PAGO", "1,000.00-"), ...fila(720, "10SET", "TIENDA B", "20.00")]);
  await expect.poll(guardado).toContain("2026-08-28");

  await page.goto("/tarjetas?tarjeta=9");
  const mes = page.getByRole("region", { name: /Gasto por mes/ });
  await mes.getByRole("button", { name: /Ago/ }).click();
  const internos = page.getByRole("region", { name: "Movimientos de la tarjeta" });
  await expect(internos.getByRole("listitem").filter({ hasText: "28 ago" })).toContainText(/Pagó .*S\/.900\.00 de su Wardadito.*S\/.1,000\.00/);
  await expect(page.getByRole("region", { name: "Consumo de la tarjeta" })).toContainText(/Pagó a sus tarjetas\s*S\/.1,070\.00\s*Sacó del Wardadito\s*S\/.900\.00\s*Guardó en el Wardadito\s*S\/.300\.00/);
  // El que no sale en ningun estado lo elige la persona
  await internos.getByRole("combobox", { name: "Tarjeta que pagó" }).click();
  await page.waitForTimeout(300);
  await page.screenshot({ path: "test-results/internos-elegir.png" });
  await page.getByRole("option").first().click();
  await expect(internos.getByRole("listitem").filter({ hasText: "29 ago" })).toContainText("Pagó ");
  for (const [ancho, alto] of [[320, 800], [1920, 945]]) {
    await page.setViewportSize({ width: ancho, height: alto });
    await page.waitForTimeout(400);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    await page.screenshot({ path: `test-results/internos-${ancho}.png`, fullPage: true });
  }
  await page.goto("/tarjetas?tarjeta=3");
  await mes.getByRole("button", { name: /Ago/ }).click();
  await expect(page.getByLabel("Deuda y pagos del mes")).toContainText(/Debía al 25.ago\.?\s*S\/.1,500\.00\s*Pagó el 28.ago\.?\s*S\/.900\.00 de su Wardadito\s*-S\/.1,000\.00\s*Pagó el 29.ago\.?\s*-S\/.70\.00\s*Faltó pagar\s*S\/.430\.00/);
  await page.waitForTimeout(400);
  await page.screenshot({ path: "test-results/deuda-1920.png", fullPage: true });
});

test("editar una tarjeta de debito: guarda los ultimos digitos de su cuenta", async ({ page }) => {
  await conSesion(page);
  const base = (DATOS.tarjetas as object[])[2] as { Id: number };
  const debito = { ...base, Id: 9, Tipo: "D", Alias: "AHORROS", Ultimos4: "1234", DiaCorte: null, DiaPago: null, LineaCredito: null, Cuentas: [] as string[] };
  await page.route("**/api/tarjetas", (r) => r.fulfill({ json: [base, debito, { ...debito, Id: 10, Ultimos4: "5678", Cuentas: ["222"] }] }));
  await page.route("**/api/tarjetas/9", (r) => r.fulfill({ json: {} }));
  let falta = true;
  await page.route("**/api/tarjetas/9/cuentas", (r) => {
    if (falta) return r.fulfill({ status: 503, json: { message: "Esta función no está disponible por ahora. Avise al administrador." } });
    debito.Cuentas = r.request().postDataJSON().Cuentas;
    return r.fulfill({ json: {} });
  });
  const dialogo = page.getByRole("dialog");
  await page.goto("/tarjetas?tarjeta=3");
  await page.getByRole("button", { name: "Editar" }).click();
  await expect(dialogo.getByLabel(/Últimos dígitos de la cuenta/)).toHaveCount(0); // las de credito no tienen
  await page.goto("/tarjetas?tarjeta=9");
  await page.getByRole("button", { name: "Editar" }).click();
  const cuenta = dialogo.getByLabel(/Últimos dígitos de la cuenta/);
  const guardar = dialogo.getByRole("button", { name: "Guardar cambios" });
  for (const [valor, aviso] of [["12345", "Escriba solo los últimos 3 o 4 dígitos de la cuenta"], ["222", /Esa cuenta ya está en/], ["011", /Esta función no está disponible/]] as const) {
    await cuenta.fill(valor);
    await guardar.click();
    await expect(page.getByText(aviso).first()).toBeVisible();
  }
  for (const [ancho, alto] of [[320, 800], [1280, 900]]) {
    await page.setViewportSize({ width: ancho, height: alto });
    await cuenta.scrollIntoViewIfNeeded();
    await page.waitForTimeout(400);
    await page.screenshot({ path: `test-results/cuenta-${ancho}.png` });
  }
  falta = false;
  await guardar.click();
  await expect(dialogo).toBeHidden();
  await page.getByRole("button", { name: "Editar" }).click();
  await expect(cuenta).toHaveValue("011");
});

test("wallet: si faltan las compras de un mes, pide su estado de cuenta en vez de decir que pagó de más", async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 11, 31, 10));
  await conSesion(page);
  (await conPagos(page)).push({ Id: 1, TarjetaId: 3, CuentaId: 1, Fecha: "2026-12-28", Monto: 500 });
  const [debito, , credito] = DATOS.tarjetas as object[];
  await page.route("**/api/tarjetas", (r) => r.fulfill({ json: [debito, { ...credito, LineaCredito: 2500, DiaCorte: 25, DiaPago: 20 }] }));
  await page.route("**/api/transacciones", (r) => r.fulfill({ json: [{ ...tx(1, comida, 40, "TIENDA A 01/06"), TarjetaId: 3, Fecha: "2026-11-20T00:00:00.000Z" }] }));
  await page.goto("/tarjetas?tarjeta=3");
  await page.getByRole("region", { name: "Gasto por mes" }).getByRole("button", { name: /Dic/ }).click();
  const linea = page.getByRole("region", { name: "Línea de la tarjeta" });
  await expect(linea).toContainText(/Cuotas\s*S\/.40\.00.*Pagó el 28.dic\.?\s*-S\/.500\.00.*Falta importar el estado de cuenta de diciembre/);
  await expect(linea).not.toContainText(/Pagó de más|Debía|Compras del mes/);
  await expect(page.getByText("Próximo corte")).toHaveCount(0);
  await expect(page.getByText("Aún no tiene compras de diciembre en la app.")).toBeVisible();
  for (const [ancho, alto] of [[320, 800], [1920, 945]]) {
    await page.setViewportSize({ width: ancho, height: alto });
    await page.waitForTimeout(500);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    await page.screenshot({ path: `test-results/mes-sin-estado-${ancho}.png`, fullPage: true });
  }
});

test("wallet: la linea cuenta todo lo que se debe, no solo lo del periodo nuevo", async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 11, 29, 10));
  await conSesion(page);
  await conPagos(page);
  const gasto = (Id: number, Fecha: string, Monto: number, Descripcion = "TIENDA") => ({ ...tx(Id, comida, Monto, Descripcion), TarjetaId: 3, Fecha: `${Fecha}T00:00:00.000Z` });
  await page.route("**/api/tarjetas", (r) => r.fulfill({ json: [{ ...(DATOS.tarjetas as object[])[2], LineaCredito: 3500, DiaCorte: 25, DiaPago: 20 }] }));
  await page.route("**/api/transacciones", (r) => r.fulfill({ json: [gasto(1, "2026-12-10", 1700), gasto(2, "2026-12-20", 300, "TIENDA A 01/06")] }));
  await page.goto("/tarjetas?tarjeta=3");
  const linea = page.getByRole("region", { name: "Línea de la tarjeta" });
  await expect(linea).toContainText(/Debe en total\s*S\/.3,500\.00\s*Le queda para usar\s*S\/.0\.00\s*Línea de crédito: S\/.3,500\.00\s*100 %/);
  await expect(linea).toContainText(/Pago del 20 de enero\s*S\/.2,000\.00\s*Pago del 20 de febrero\s*Puede subir hasta el 25 de enero\s*S\/.300\.00\s*Desde marzo, en cuotas\s*S\/.1,200\.00\s*Le quedará cuando pague\s*S\/.2,000\.00/);
  for (const [ancho, alto] of [[320, 800], [1280, 800], [1920, 945]]) {
    await page.setViewportSize({ width: ancho, height: alto });
    await page.waitForTimeout(500);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    await page.screenshot({ path: `test-results/linea-${ancho}.png`, fullPage: true });
  }
  // Al pagar, se libera
  await page.getByRole("button", { name: "Ya pagué" }).click();
  await page.getByRole("button", { name: "Guardar" }).click();
  await expect(linea).toContainText(/Debe en total\s*S\/.1,500\.00\s*Le queda para usar\s*S\/.2,000\.00/);
  await expect(linea).toContainText(/Pago del 20 de enero\s*Pagado/);
  await expect(page.getByText("Próximo pago")).toHaveCount(0); // la fecha ya va con su monto
  // Con el estado de cuenta manda la linea utilizada del banco, menos lo pagado y mas lo comprado despues
  await expect(linea.getByRole("button", { name: /Igualar/ })).toHaveCount(0);
  await page.getByRole("button", { name: "Importar estado de cuenta" }).click();
  await page.getByRole("dialog").getByLabel("Elegir archivo PDF").setInputFiles(pdf([
    [40, 780, "TARJETA **** **** **** 5520"], [40, 765, "Fecha de corte: 25/12/2026"],
    [40, 750, "Linea de credito S/"], [200, 750, "Linea utilizada S/"], [360, 750, "Credito disponible S/"],
    [40, 735, "4,500"], [200, 735, "3,900.50"], [360, 735, "599.50"],
    [40, 700, "10/12/2026"], [120, 700, "TIENDA"], [398, 700, "1,700.00"], [40, 680, "20/12/2026"], [120, 680, "TIENDA A 01/06"], [398, 680, "300.00"],
  ]));
  await expect(page.getByText(/3,900\.50 al 25/)).toBeVisible(); // aunque sus gastos ya estaban registrados
  await page.unroute("**/api/transacciones");
  await page.route("**/api/transacciones", (r) => r.fulfill({ json: [gasto(1, "2026-12-10", 1700), gasto(2, "2026-12-20", 300, "TIENDA A 01/06"), gasto(3, "2026-12-28", 100)] }));
  await page.reload();
  await expect(linea).toContainText(/Debe en total\s*S\/.2,000\.50\s*Le queda para usar\s*S\/.1,499\.50.*Otros, según su banco\s*S\/.400\.50.*Según su estado de cuenta del 25.dic/);
  for (const [ancho, alto] of [[320, 800], [1920, 945]]) {
    await page.setViewportSize({ width: ancho, height: alto });
    await page.waitForTimeout(300);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    await page.addStyleTag({ content: "* { opacity: 1 !important }" }); // el reloj fijo detiene la animacion de entrada
    await linea.screenshot({ path: `test-results/estado-${ancho}.png` });
  }

});

test("avisos del banco: direccion propia, confirmacion, y el pago leido por correo llega al wallet", async ({ page }) => {
  const errores: string[] = [];
  page.on("pageerror", (e) => errores.push(e.message));
  const mes = new Date().toLocaleDateString("en-CA").slice(0, 7);
  const base = { Tarjeta: null, Detalle: null, TransaccionId: null };
  let buzon: Record<string, unknown> = { Disponible: false, Direccion: null, Enlace: null, UltimaLectura: null, Error: null, SinLeer: [], Movimientos: [] };
  await conSesion(page);
  await page.route("**/api/tarjetas", (r) => r.fulfill({ json: [
    { Id: 9, Banco: "BCP", Alias: "Ahorros", Tipo: "D", Ultimos4: "3333", Marca: "VISA", Moneda: "PEN", Cuentas: ["011"], NumerosAnteriores: [] },
    { Id: 3, Banco: "BCP", Alias: "Credito demo", Tipo: "C", Ultimos4: "1111", Marca: "VISA", Moneda: "PEN", LineaCredito: 3000, DiaCorte: 25, DiaPago: 12, Cuentas: [], NumerosAnteriores: [] },
  ] }));
  await page.route("**/api/transacciones", (r) => r.fulfill({ json: [{ ...tx(1, comida, 5, "BODEGA DEMO"), TarjetaId: 9, Fecha: `${mes}-01T00:00:00.000Z` }] }));
  await page.route("**/api/buzon", (r) => r.fulfill({ json: buzon }));
  await page.route("**/api/buzon/leer", (r) => {
    buzon = { ...buzon, UltimaLectura: new Date().toISOString(), Movimientos: [
      { ...base, Id: 1, Tipo: "S", Fecha: `${mes}-01`, Monto: 300, Cuenta: "011" },
      { ...base, Id: 2, Tipo: "T", Fecha: `${mes}-01`, Monto: 500, Cuenta: "5011", Tarjeta: "1111" },
      { ...base, Id: 3, Tipo: "G", Fecha: `${mes}-01`, Monto: 50, Cuenta: "022" },
      { ...base, Id: 4, Tipo: "C", Fecha: `${mes}-01`, Monto: 8, Cuenta: null, Tarjeta: "9999", Detalle: "BODEGA DEMO" },
    ], Anteriores: { Nuevos: 40, Repetidos: 2, Gastos: 12, YaRegistrados: 25, SinComprobar: 0, Error: null }, SinLeer: [{ Asunto: "Aviso de prueba", Fecha: new Date().toISOString() }] };
    return r.fulfill({ json: buzon });
  });
  await page.goto("/perfil?ver=conexiones");
  const tarjeta = page.getByRole("region", { name: "Avisos de su banco" });
  await expect(tarjeta).toContainText("No disponible por ahora.");
  await expect(tarjeta.getByRole("button", { name: "Leer ahora" })).toHaveCount(0);

  buzon = { ...buzon, Disponible: true, Direccion: "app+cf1-0123456789ab@ejemplo.test", Enlace: "https://mail-settings.google.com/mail/vf-demo" };
  await page.reload();
  // La guia abre en la confirmacion si Google ya la mando
  await tarjeta.getByRole("button", { name: "Vincular mi correo" }).click();
  const guia = page.getByRole("dialog");
  await expect(guia).toContainText("Paso 2 de 5");
  await expect(guia.getByRole("link", { name: "Confirmar en Google" })).toHaveAttribute("href", "https://mail-settings.google.com/mail/vf-demo");
  await guia.getByRole("button", { name: "Atrás" }).click();
  await expect(guia).toContainText("app+cf1-0123456789ab@ejemplo.test");
  await expect(guia.getByRole("link", { name: "Abrir reenvío en Gmail" })).toHaveAttribute("href", /^https:\/\/mail\.google\.com\/.*#settings\/fwdandpop$/);
  for (const [i, texto] of ["app+cf1", "Confirmar en Google", "notificaciones@notificacionesbcp.com.pe OR notificaciones@yape.pe", "from:(notificacionesbcp.com.pe OR yape.pe) after:", "Aún no llega ninguno"].entries()) {
    await expect(guia).toContainText(texto);
    for (const ancho of [320, 1280]) {
      await page.setViewportSize({ width: ancho, height: 900 });
      await page.waitForTimeout(250);
      expect(await guia.evaluate((e) => e.scrollWidth <= e.clientWidth), `${ancho}: paso ${i + 1}`).toBe(true);
      await page.screenshot({ path: `test-results/guia-${i + 1}-${ancho}.png` });
    }
    await guia.getByRole("button", { name: i < 4 ? "Siguiente" : "Listo" }).click();
  }
  await expect(guia).toBeHidden();
  await expect(tarjeta.getByRole("link", { name: "Confirmar en Google" })).toHaveAttribute("href", "https://mail-settings.google.com/mail/vf-demo");
  await tarjeta.getByRole("button", { name: "Vincular mi correo" }).click();
  for (let i = 0; i < 3; i++) await guia.getByRole("button", { name: "Siguiente" }).click();
  await guia.getByRole("button", { name: "Leer ahora" }).click();
  await expect(page.getByText("4 avisos nuevos del banco")).toBeVisible();
  await expect(guia).toContainText(/BCP\s*4 avisos/);
  await guia.getByRole("button", { name: "Listo" }).click();
  await expect(tarjeta).toContainText("la cuenta terminada en 022");
  await expect(tarjeta).toContainText("la tarjeta terminada en 9999");
  await tarjeta.getByText("Correos que no se registraron (1)").click();
  await expect(tarjeta).toContainText("Aviso de prueba");
  await expect(tarjeta).toContainText(/Gastos agregados\s*12\s*Compras que ya estaban registradas\s*25/);
  await expect(tarjeta).not.toContainText("no se pudo comprobar");
  for (const ancho of [320, 1280]) {
    await page.setViewportSize({ width: ancho, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: `test-results/buzon-${ancho}.png`, fullPage: true });
  }

  await page.goto("/tarjetas?tarjeta=9");
  const internos = page.getByRole("region", { name: "Movimientos de la tarjeta" });
  await expect(internos.getByRole("listitem").filter({ hasText: "Pagó" })).toContainText(/Pagó .*S\/.300\.00 de su Wardadito.*S\/.500\.00/);
  await expect(internos.getByRole("combobox")).toHaveCount(0);
  await page.screenshot({ path: "test-results/buzon-wallet.png", fullPage: true });

  // En Transacciones se ven, pero no suman en ingresos ni en gastos, ni se editan
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/transacciones");
  await expect(page.getByText("Todas (4)")).toBeVisible();
  await expect(page.getByText("Gastos (1)")).toBeVisible();
  await expect(page.getByText("Ingresos (0)")).toBeVisible();
  await expect(page.getByRole("row", { name: /Pagó BCP/ })).toContainText(/Pago de tarjeta\s*-S\/.500\.00/);
  await expect(page.getByRole("row", { name: /Pagó BCP/ }).getByText(/500\.00/)).toHaveClass(/text-destructive/);
  await expect(page.getByRole("row", { name: /Sacó del Wardadito/ })).toContainText("Traslado");
  await expect(page.getByRole("row", { name: /Sacó del Wardadito/ })).toContainText(/\+S\/.300\.00/);
  await expect(page.getByRole("row", { name: /Sacó del Wardadito/ }).getByRole("button")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^Eliminar (?!varios)/ })).toHaveCount(1);
  for (const ancho of [320, 1280]) {
    await page.setViewportSize({ width: ancho, height: 900 });
    await page.waitForTimeout(500);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: `test-results/internos-tx-${ancho}.png`, fullPage: true });
  }
  expect(errores).toEqual([]);
});

test("mi perfil: nombre, contrasena, sesiones y preferencias", async ({ page }) => {
  await conSesion(page);
  const enviados: unknown[] = [];
  let perfil = { id: 1, nombre: "Usuario Demo", email: "demo@ejemplo.test", desde: "2026-01-15T15:00:00.000Z" };
  const chrome = "Mozilla/5.0 (Windows NT 10.0) Chrome/140 Safari/537";
  let sesiones = [{ Id: 3, Fecha: "2026-12-29T15:00:00.000Z", Metodo: "C", Navegador: chrome, Actual: true }, { Id: 2, Fecha: "2026-12-28T15:00:00.000Z", Metodo: "C", Navegador: "Android Chrome/140", Actual: false }, { Id: 1, Fecha: "2026-12-27T15:00:00.000Z", Metodo: "G", Navegador: null, Actual: false }];
  await page.route("**/api/auth/perfil", (r) => {
    if (r.request().method() === "PATCH") { enviados.push(r.request().postDataJSON()); perfil = { ...perfil, nombre: r.request().postDataJSON().Nombre }; }
    return r.fulfill({ json: perfil });
  });
  await page.route("**/api/auth/sesiones", (r) => r.fulfill({ json: sesiones }));
  await page.route("**/api/auth/sesiones/cerrar", (r) => {
    const { Id } = r.request().postDataJSON() as { Id?: number };
    enviados.push({ Id });
    sesiones = sesiones.filter((s) => (Id ? s.Id !== Id : s.Actual));
    return r.fulfill({ json: { cerradas: 1 } });
  });
  let correcta = false;
  await page.route("**/api/auth/clave", (r) => { enviados.push(Object.keys(r.request().postDataJSON())); return correcta ? r.fulfill({ json: {} }) : r.fulfill({ status: 400, json: { message: "La contraseña actual no es correcta" } }); });
  await page.goto("/perfil");

  await page.getByRole("button", { name: "Editar nombre" }).click();
  await page.getByLabel("Nombre completo").fill("Usuario Nuevo");
  await page.getByRole("button", { name: "Guardar" }).click();
  await expect(page.getByRole("heading", { name: "Usuario Nuevo" })).toBeVisible();

  const seguridad = page.getByRole("region", { name: "Seguridad" });
  await expect(seguridad.getByRole("listitem")).toHaveCount(3);
  await expect(seguridad.getByRole("listitem").first()).toContainText("Este equipo");
  for (const ancho of [320, 768, 1280]) {
    await page.setViewportSize({ width: ancho, height: 900 });
    await page.waitForTimeout(400);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), String(ancho)).toBe(true);
    await page.screenshot({ path: `test-results/perfil-${ancho}.png`, fullPage: true });
  }
  await seguridad.getByRole("button", { name: /^Cerrar Chrome en Android/ }).click();
  await expect(seguridad.getByRole("listitem")).toHaveCount(2);

  await seguridad.getByRole("button", { name: "Cambiar contraseña" }).click();
  const clave = async (nueva: string, repetida: string) => {
    await page.getByLabel("Contraseña actual").fill("clave-de-prueba");
    await page.getByLabel("Contraseña nueva", { exact: true }).fill(nueva);
    await page.getByLabel("Repita la contraseña nueva").fill(repetida);
    await page.getByRole("button", { name: "Guardar" }).click();
  };
  await clave("clave-nueva-1", "clave-nueva-2");
  await expect(page.getByText("no coincide en los dos campos")).toBeVisible();
  await clave("clave-nueva-1", "clave-nueva-1");
  await expect(page.getByText("La contraseña actual no es correcta")).toBeVisible();
  await expect(page).toHaveURL(/perfil/); // equivocarse no cierra la sesion
  correcta = true;
  await clave("clave-nueva-1", "clave-nueva-1");
  await expect(page.getByText("Contraseña cambiada")).toBeVisible();
  expect(enviados).toEqual([{ Nombre: "Usuario Nuevo" }, { Id: 2 }, ["Actual", "Nueva"], ["Actual", "Nueva"]]);

  await page.getByRole("button", { name: "Preferencias" }).click();
  await expect(page).toHaveURL(/ver=preferencias/);
  const preferencias = page.getByRole("region", { name: "Preferencias" });
  await preferencias.getByRole("switch", { name: "Modo oscuro" }).click();
  await expect(page.locator("html")).toHaveClass(/dark/);
  await preferencias.getByLabel("Tarjeta para gastos nuevos").click();
  await page.waitForTimeout(300);
  await page.screenshot({ path: "test-results/elegir-tarjeta-oscuro.png" });
  await page.getByRole("option").nth(1).click();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("cf_ui")!).state.tarjetaPredeterminada)).toBeGreaterThan(0);
  await page.screenshot({ path: "test-results/perfil-oscuro.png", fullPage: true });
});

test("motivo: se pone sin perder el nombre de la persona", async ({ page }) => {
  await conSesion(page);
  const otros = { ...comida, Id: 77, Nombre: "Otros gastos" };
  const pagos: Record<string, unknown>[] = [{ ...tx(1, otros, 15, "PERSONA DEM"), TarjetaId: 5 }, { ...tx(2, comida, 9, "BODEGA DEMO"), Motivo: "Desayuno" }, { ...tx(3, comida, 4, "MINIMARKET DEMO"), TarjetaId: 5 }];
  await page.route("**/api/categorias", (r) => r.fulfill({ json: [sueldo, comida, casa, otros] }));
  await page.route("**/api/tarjetas", (r) => r.fulfill({ json: [{ Id: 5, Banco: "Yape", Alias: "Personal", Tipo: "B", Ultimos4: null, Marca: null, Moneda: "PEN", Fondos: null, VinculadaId: null, Cuentas: [], NumerosAnteriores: [] }] }));
  await page.route("**/api/transacciones", (r) => r.fulfill({ json: pagos }));
  let enviado: Record<string, unknown> = {};
  await page.route("**/api/transacciones/1", (r) => {
    if (r.request().method() !== "PATCH") return r.fallback();
    enviado = r.request().postDataJSON();
    Object.assign(pagos[0], enviado, { categoria: comida });
    return r.fulfill({ json: pagos[0] });
  });
  await page.goto("/transacciones");
  await expect(page.getByText("Desayuno")).toBeVisible();
  await expect(page.locator("[data-slot=icono-minimarket]")).toHaveCount(1);
  // Las manos con dinero solo en el yapeo sin clasificar
  await expect(page.locator("[data-slot=icono-yapeo]")).toHaveCount(1);
  await expect(page.getByRole("button", { name: /^Poner motivo/ })).toHaveCount(1);
  for (const ancho of [320, 390, 1280]) {
    await page.setViewportSize({ width: ancho, height: 900 });
    await page.waitForTimeout(400);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.getByRole("button", { name: /^Poner motivo/ }).scrollIntoViewIfNeeded();
    await page.screenshot({ path: `test-results/motivo-${ancho}.png` });
  }
  const dialogo = page.getByRole("dialog", { name: "Poner motivo del gasto" });
  const cerrar = async () => { await page.keyboard.press("Escape"); await expect(page.getByRole("dialog")).toHaveCount(0); };
  // Toda la fila lo abre, menos el lapiz; una que ya tiene motivo no
  await page.getByRole("row", { name: /PERSONA DEM/ }).getByText("15.00").click();
  await expect(dialogo).toBeVisible();
  await cerrar();
  await page.getByRole("row", { name: /PERSONA DEM/ }).getByRole("button", { name: /^Editar/ }).click();
  await expect(page.getByRole("dialog", { name: "Editar transacción" })).toBeVisible();
  await cerrar();
  await page.getByRole("row", { name: /PERSONA DEM/ }).getByRole("button", { name: /^Eliminar/ }).click();
  await expect(dialogo).toHaveCount(0);
  await page.getByRole("button", { name: "Cancelar" }).click();
  await page.getByText("BODEGA DEMO").click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByText("PERSONA DEM").click();
  await expect(dialogo).toBeVisible();
  await cerrar();
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.getByRole("button", { name: "Poner motivo del gasto a PERSONA DEM" }).click();
  await expect(dialogo).toContainText("PERSONA DEM · S/ 15.00");
  await expect(dialogo.getByLabel("Motivo")).toBeVisible();
  await expect(dialogo.getByLabel("Monto")).toHaveCount(0);
  await dialogo.getByLabel("Categoría").click();
  await page.getByRole("option", { name: comida.Nombre }).click();
  const escribir = dialogo.getByLabel("Motivo");
  await escribir.pressSequentially("Reparación 24/7 de cañería #1!");
  await expect(escribir).toHaveValue("Reparación 247 de cañería 1");
  await escribir.clear();
  await escribir.pressSequentially("a".repeat(65));
  await expect(escribir).toHaveValue("a".repeat(60));
  await escribir.fill("Almuerzo del equipo");
  await page.screenshot({ path: "test-results/motivo-form.png" });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(400);
  await page.screenshot({ path: "test-results/motivo-form-390.png" });
  expect((await dialogo.getByRole("button", { name: "Guardar" }).boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await page.setViewportSize({ width: 1280, height: 900 });
  await dialogo.getByRole("button", { name: "Guardar" }).click();
  await expect(dialogo).toBeHidden();
  expect(enviado).toMatchObject({ Motivo: "Almuerzo del equipo", Descripcion: "PERSONA DEM", CategoriaId: comida.Id });
  const fila = page.getByRole("row", { name: /PERSONA DEM/ });
  await expect(fila).toContainText("Almuerzo del equipo");
  await expect(page.locator("[data-slot=icono-yapeo]")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^Poner motivo/ })).toHaveCount(0);
  await fila.getByRole("button", { name: /^Editar/ }).click();
  const alto = async (campo: string) => (await page.getByRole("dialog").getByLabel(campo).boundingBox())!.y;
  const [nombre, monto, motivo] = [await alto("Nombre de quien recibe el pago"), await alto("Monto"), await alto("Motivo")];
  expect(nombre < monto && monto < motivo).toBe(true);
  await page.waitForTimeout(300);
  await page.screenshot({ path: "test-results/motivo-editar.png" });
  await page.getByLabel("Nombre de quien recibe el pago").fill("PLIN - ANA 123 PER*$");
  await expect(page.getByLabel("Nombre de quien recibe el pago")).toHaveValue("PLIN - ANA 123 PER*");
});

test("motivo y nombre largos se leen completos", async ({ page }) => {
  await conSesion(page);
  const nombre = "MARIA DE LOS ANGELES FERNANDEZ CASTRO DEMO";
  const motivo = "Pago de servicio para reparación de tubería de la cocina";
  await page.route("**/api/transacciones", (r) => r.fulfill({ json: [{ ...tx(1, comida, 1234.5, nombre), Motivo: motivo }, tx(2, comida, 9, "BODEGA DEMO")] }));
  await page.goto("/transacciones");
  for (const ancho of [320, 390, 1024, 1280, 1680]) {
    await page.setViewportSize({ width: ancho, height: 900 });
    await page.waitForTimeout(500);
    for (const texto of [nombre, motivo]) {
      const p = page.locator("main p", { hasText: texto }).last();
      expect(await p.evaluate((e) => (e.scrollHeight <= e.clientHeight + 1 ? "" : `${e.scrollHeight}/${e.clientHeight} ${e.clientWidth} ${e.className}`)), `${ancho}: ${texto}`).toBe("");
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.locator("main p", { hasText: motivo }).last().scrollIntoViewIfNeeded();
    await page.screenshot({ path: `test-results/largo-${ancho}.png` });
  }
});

test("la hora sale junto a la fecha y ordena los del mismo dia", async ({ page }) => {
  await conSesion(page);
  await page.route("**/api/transacciones", (r) => r.fulfill({ json: [tx(1, comida, 5, "SIN HORA DEMO"), { ...tx(2, comida, 9, "BODEGA DEMO"), Hora: "09:05" }, { ...tx(3, comida, 12, "TAXI DEMO"), Hora: "21:40" }] }));
  await page.goto("/transacciones");
  for (const ancho of [320, 390, 1280]) {
    await page.setViewportSize({ width: ancho, height: 900 });
    await page.waitForTimeout(400);
    const texto = await page.locator("main").innerText();
    const [taxi, bodega, sin] = ["TAXI DEMO", "BODEGA DEMO", "SIN HORA DEMO"].map((n) => texto.indexOf(n));
    expect(taxi > 0 && taxi < bodega && bodega < sin, String(ancho)).toBe(true);
    expect(texto).toContain("9:40 p. m.");
    expect(texto).toContain("9:05 a. m.");
    // La hora se ve entera, sin cortarse
    for (const h of ["9:40 p. m.", "9:05 a. m."]) expect(await page.locator("main p", { hasText: h }).last().evaluate((e) => e.scrollWidth <= e.clientWidth && e.scrollHeight <= e.clientHeight + 1), `${ancho}: ${h}`).toBe(true);
    // En la tabla la columna Fecha queda limpia: la hora va en el texto de abajo
    if (ancho === 1280) for (const f of await page.locator("main tbody tr td:first-child").allInnerTexts()) expect(f).not.toMatch(/ m\./);
    await page.getByText("SIN HORA DEMO").last().scrollIntoViewIfNeeded();
    await page.screenshot({ path: `test-results/hora-${ancho}.png` });
  }
});

test("eliminar varios: por tarjeta y mes, con confirmacion y lo leido de sus estados", async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 11, 29, 14, 5));
  await conSesion(page);
  const mov = (id: number, fecha: string, TarjetaId: number | null, monto = 10) => ({ ...tx(id, comida, monto, "COMPRA DEMO " + id), Fecha: `${fecha}T05:00:00.000Z`, TarjetaId });
  let lista = [mov(1, "2026-12-05", 2), { ...mov(2, "2026-12-06", 2, 15), Motivo: "Cena" }, mov(3, "2026-11-05", 2), mov(4, "2026-12-07", 3), mov(5, "2026-12-08", null)];
  await page.route("**/api/transacciones", (r) => r.fulfill({ json: lista }));
  const enviados: number[][] = [];
  await page.route("**/api/transacciones/retirar", (r) => {
    const { Ids } = r.request().postDataJSON() as { Ids: number[] };
    enviados.push(Ids);
    lista = lista.filter((m) => !Ids.includes(m.Id));
    return r.fulfill({ json: { retirados: Ids.length } });
  });
  await page.goto("/transacciones");
  await page.evaluate(() => {
    const ui = JSON.parse(localStorage.getItem("cf_ui") ?? '{"state":{},"version":0}');
    const pago = (Fecha: string) => ({ Fecha, Monto: 5 });
    ui.state.estadosTarjeta = { 2: { cierres: [{ hasta: "2026-12-10", total: 9 }, { hasta: "2026-11-10", total: 9 }], pagos: [pago("2026-12-01"), pago("2026-11-01")] }, 3: { cierres: [], pagos: [pago("2026-12-01")] } };
    localStorage.setItem("cf_ui", JSON.stringify(ui));
  });
  await page.reload();
  const abrir = () => page.getByRole("button", { name: "Eliminar varios" }).click();
  const ventana = page.getByRole("dialog");
  await abrir();
  await expect(ventana.getByRole("button", { name: "Eliminar", exact: true })).toBeDisabled(); // sin elegir tarjeta no borra
  const tarjeta = ventana.getByRole("combobox", { name: "Tarjeta" });
  await tarjeta.click();
  await expect(page.getByRole("option", { name: "Todas las tarjetas" })).toBeVisible();
  await page.waitForTimeout(300);
  await page.screenshot({ path: "test-results/eliminar-varios-tarjetas.png" });
  await page.getByRole("option", { name: /0937/ }).click();
  await expect(ventana.getByRole("status")).toContainText("2 movimientos");
  await expect(ventana.getByRole("status")).toContainText("25.00");
  for (const ancho of [320, 1280]) {
    await page.setViewportSize({ width: ancho, height: 900 });
    await page.waitForTimeout(300);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: `test-results/eliminar-varios-${ancho}.png` });
  }
  await ventana.getByRole("button", { name: "Eliminar 2" }).click();
  const pregunta = page.getByRole("alertdialog");
  await expect(pregunta).toContainText("¿Eliminar 2 movimientos?");
  await expect(pregunta).toContainText("1 con motivo");
  await page.screenshot({ path: "test-results/eliminar-varios-pregunta.png" });
  await pregunta.getByRole("button", { name: "Cancelar" }).click();
  expect(enviados).toEqual([]);
  await ventana.getByRole("button", { name: "Eliminar 2" }).click();
  await pregunta.getByRole("button", { name: "Eliminar" }).click();
  await expect(page.getByText("2 movimientos eliminados")).toBeVisible();
  expect(enviados).toEqual([[1, 2]]);
  // Solo se olvida lo de esa tarjeta en ese mes
  const estados = await page.evaluate(() => JSON.parse(localStorage.getItem("cf_ui")!).state.estadosTarjeta);
  expect(estados).toEqual({ 2: { cierres: [{ hasta: "2026-11-10", total: 9 }], pagos: [{ Fecha: "2026-11-01", Monto: 5 }] }, 3: { cierres: [], pagos: [{ Fecha: "2026-12-01", Monto: 5 }] } });
  await abrir();
  await elegirTarjeta(page, tarjeta, "Todas las tarjetas");
  await ventana.getByRole("button", { name: /^Mes: / }).click();
  await page.waitForTimeout(300);
  await page.screenshot({ path: "test-results/eliminar-varios-meses.png" });
  await page.getByRole("dialog", { name: "Elegir mes" }).getByRole("button", { name: "Todos los meses" }).click();
  await ventana.getByRole("button", { name: "Eliminar 2" }).click();
  await pregunta.getByRole("button", { name: "Eliminar" }).click();
  await expect.poll(() => enviados[1]).toEqual([3, 4]); // lo que no tiene tarjeta, como los sueldos, se queda
  await expect(ventana).toBeHidden();
  await page.setViewportSize({ width: 320, height: 900 });
  await page.waitForTimeout(300);
  await page.screenshot({ path: "test-results/eliminar-varios-encabezado.png" });
});

test("la hora se puede poner al editar, y en un gasto nuevo de hoy ya viene puesta", async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 11, 29, 14, 5));
  await conSesion(page);
  const enviados: unknown[] = [];
  await page.route(/\/api\/transacciones(\/\d+)?$/, (r) => {
    if (r.request().method() === "GET") return r.fulfill({ json: [{ ...tx(1, comida, 5, "COMPRA DEMO"), Fecha: "2026-12-29T05:00:00.000Z" }] });
    enviados.push([r.request().method(), r.request().postDataJSON().Hora]);
    return r.fulfill({ json: {} });
  });
  await page.goto("/transacciones");
  const hora = page.getByLabel("Hora (opcional)");
  const guardar = async () => { await page.getByRole("button", { name: "Guardar" }).click(); await expect(page.getByRole("dialog")).toBeHidden(); };
  const nuevo = async () => {
    await page.getByRole("button", { name: "Nueva transacción" }).click();
    await expect(hora).toHaveValue("14:05");
    await page.getByLabel("Categoría").click();
    await page.getByRole("option", { name: "Alimentacion" }).click();
    await page.getByLabel("Monto").fill("8");
  };

  await page.getByRole("button", { name: /^Editar/ }).click();
  await expect(hora).toHaveValue(""); // no se inventa
  await guardar();
  await page.getByRole("button", { name: /^Editar/ }).click();
  await hora.fill("19:30");
  for (const ancho of [320, 1280]) {
    await page.setViewportSize({ width: ancho, height: 900 });
    await page.waitForTimeout(300);
    expect(await page.getByRole("dialog").evaluate((e) => e.scrollWidth <= e.clientWidth)).toBe(true);
    await hora.scrollIntoViewIfNeeded();
    await page.screenshot({ path: `test-results/hora-form-${ancho}.png` });
  }
  await guardar();
  await nuevo();
  await guardar();
  // Otro dia: la hora de ahora no es la de ese gasto
  await nuevo();
  await page.getByLabel("Fecha").fill("2026-12-20");
  await expect(hora).toHaveValue("");
  await guardar();
  expect(enviados).toEqual([["PATCH", undefined], ["PATCH", "19:30"], ["POST", "14:05"], ["POST", undefined]]);
});

test("envios a su propio nombre: traslado si llegan a otra cuenta de la app, gasto si no", async ({ page }) => {
  const errores: string[] = [];
  page.on("pageerror", (e) => errores.push(e.message));
  const mes = new Date().toLocaleDateString("en-CA").slice(0, 7);
  await conSesion(page);
  const billetera = (Id: number, Banco: string) => ({ Id, Banco, Alias: "Personal", Tipo: "B", Ultimos4: null, Marca: null, Moneda: "PEN", Fondos: 200, VinculadaId: null, Cuentas: [], NumerosAnteriores: [] });
  let billeteras = [billetera(5, "Yape")];
  await page.route("**/api/tarjetas", (r) => r.fulfill({ json: billeteras }));
  const pago = (id: number, monto: number, texto: string) => ({ ...tx(id, comida, monto, texto), TarjetaId: 5, Fecha: `${mes}-01T00:00:00.000Z` });
  await page.route("**/api/transacciones", (r) => r.fulfill({ json: [pago(1, 84, "PLIN - USUARIO DEMO"), pago(2, 10, "Usuario Dem*"), pago(3, 6, "BODEGA DEMO")] }));

  await page.goto("/transacciones");
  await expect(page.getByText("Gastos (3)")).toBeVisible();
  await expect(page.getByText(/3 movimientos/)).toContainText("100.00");
  billeteras = [billetera(5, "Yape"), billetera(6, "Plin")];
  await page.reload();
  await expect(page.getByText("Todas (3)")).toBeVisible();
  await expect(page.getByText("Gastos (2)")).toBeVisible();
  await expect(page.getByText(/3 movimientos/)).toContainText("16.00");
  const fila = page.getByRole("row", { name: /PLIN - USUARIO DEMO/ });
  await expect(fila).toContainText("Traslado");
  await expect(fila.getByRole("button")).toHaveCount(2);
  await fila.getByRole("button", { name: /^Editar/ }).click();
  await expect(page.getByRole("dialog")).toContainText(/Alimentaci|Comida/i);
  await page.keyboard.press("Escape");
  for (const ancho of [320, 1280]) {
    await page.setViewportSize({ width: ancho, height: 900 });
    await page.waitForTimeout(400);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: `test-results/propios-${ancho}.png`, fullPage: true });
  }

  await page.goto("/tarjetas?tarjeta=5");
  await expect(page.getByRole("region", { name: "Saldo de la billetera" })).toContainText("100.00");
  await expect(page.getByRole("region", { name: "Movimientos de la billetera" })).toContainText("Envío a su cuenta");
  expect(errores).toEqual([]);
});

test("wallet: al leer por correo el pago de la tarjeta, su linea vuelve sola", async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 11, 29, 10));
  await conSesion(page);
  await page.route("**/api/tarjetas", (r) => r.fulfill({ json: [
    { Id: 3, Banco: "BCP", Alias: "Credito demo", Tipo: "C", Ultimos4: "1111", Marca: "VISA", Moneda: "PEN", LineaCredito: 3500, DiaCorte: 25, DiaPago: 20, Cuentas: [], NumerosAnteriores: [] },
    { Id: 9, Banco: "BCP", Alias: "Ahorros", Tipo: "D", Ultimos4: "3333", Marca: "VISA", Moneda: "PEN", Cuentas: ["011"], NumerosAnteriores: [] },
  ] }));
  await page.route("**/api/transacciones", (r) => r.fulfill({ json: [{ ...tx(1, comida, 2000, "TIENDA"), TarjetaId: 3, Fecha: "2026-12-10T00:00:00.000Z" }] }));
  const buzon = (Movimientos: object[]) => page.route("**/api/buzon", (r) => r.fulfill({ json: { Disponible: true, Direccion: null, Enlace: null, UltimaLectura: null, Error: null, SinLeer: [], Movimientos } }));
  await buzon([]);
  await page.goto("/tarjetas?tarjeta=3");
  const linea = page.getByRole("region", { name: "Línea de la tarjeta" });
  await expect(linea).toContainText(/Debe en total\s*S\/.2,000\.00\s*Le queda para usar\s*S\/.1,500\.00/);
  await buzon([{ Id: 1, Tipo: "T", Fecha: "2026-12-29", Monto: 2000, Cuenta: "011", Tarjeta: "1111", Detalle: "VISA", TransaccionId: null }]);
  await page.reload();
  await expect(linea).toContainText(/Debe en total\s*S\/.0\.00\s*Le queda para usar\s*S\/.3,500\.00/);
});

test("menu lateral: al contraerlo los iconos no se mueven de su sitio", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await conSesion(page);
  await page.goto("/transacciones");
  const recorrido = page.evaluate(() => new Promise<{ xs: number[]; anchos: number[] }>((listo) => {
    const icono = document.querySelector("[data-slot=sidebar] nav a svg")!;
    const menu = document.querySelector("[data-slot=sidebar-container]")!;
    const xs = new Set<number>(), anchos: number[] = [], inicio = performance.now();
    const medir = (n: number) => {
      xs.add(icono.getBoundingClientRect().x);
      anchos.push(menu.getBoundingClientRect().width);
      if (n - inicio < 1500) requestAnimationFrame(medir);
      else listo({ xs: [...xs], anchos });
    };
    requestAnimationFrame(medir);
  }));
  await page.getByRole("button", { name: "Contraer menú" }).click();
  const { xs, anchos } = await recorrido;
  expect(xs).toHaveLength(1);
  expect(anchos.at(-1)).toBe(64);
  expect(new Set(anchos).size).toBeGreaterThan(4); // pasa por anchos intermedios
  await expect(page.getByRole("navigation", { name: "Módulos" }).getByText("Transacciones")).toBeHidden();
  const [campana, usuario] = await Promise.all([page.getByRole("button", { name: /^Notificaciones/ }).filter({ visible: true }).boundingBox(), page.getByRole("button", { name: "Menú de Usuario Demo" }).boundingBox()]);
  expect(campana!.y + campana!.height).toBeLessThanOrEqual(usuario!.y);
});

/** La API de alguien que recien crea su cuenta; `escritos` junta lo que se intente guardar */
async function cuentaNueva(page: Page) {
  await conSesion(page);
  const base: Record<string, unknown> = {
    transacciones: [], tarjetas: [], "metas-ahorro": [], boletas: [], "importaciones/plantillas": [], "plan-mensual": { Ingreso: null, Gasto: null },
    buzon: { Disponible: true, Direccion: null, Enlace: null, UltimaLectura: null, Error: null, SinLeer: [], Movimientos: [] },
    telegram: { Disponible: true, Bot: "demo", Conectado: false, Error: null },
  };
  const escritos: string[] = [];
  for (const ruta of Object.keys(base)) await page.route(`**/api/${ruta}`, (r) => r.fulfill({ json: base[ruta] }));
  page.on("request", (r) => { if (r.url().includes("/api/") && r.method() !== "GET" && !r.url().includes("/auth/")) escritos.push(`${r.method()} ${r.url()}`); });
  return { base, escritos };
}

for (const [equipo, ancho, alto] of [["computadora", 1440, 900], ["tablet", 768, 1024], ["celular", 390, 844], ["celular chico", 320, 568], ["celular echado", 740, 360]] as const)
  test(`primera vez en ${equipo}: el recorrido entra a cada seccion y no deja nada`, async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width: ancho, height: alto });
    const { escritos } = await cuentaNueva(page);
    const fallos: string[] = [];
    page.on("pageerror", (e) => fallos.push(e.message));
    await page.goto("/");
    const guia = page.locator('[role="dialog"][aria-labelledby="guia-titulo"]');
    await expect(guia).toContainText("¡Hola, Usuario!");
    await expect(page.getByRole("dialog").filter({ hasText: "plan del mes" })).toHaveCount(0);
    await page.screenshot({ path: `test-results/guia-${ancho}-00.png` });
    await guia.getByRole("button", { name: "Empezar" }).click();

    const rutas = new Set<string>();
    const titulos: string[] = [];
    for (let i = 1; i < 60; i++) {
      await expect(guia).toBeVisible();
      await page.waitForTimeout(450);
      const titulo = (await guia.getByRole("heading").textContent())!;
      const caja = (await guia.boundingBox())!;
      expect(caja.x >= 0 && caja.x + caja.width <= ancho && caja.y >= 0 && caja.y + caja.height <= alto, `${titulo}: se sale`).toBe(true);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), titulo).toBeLessThanOrEqual(0);
      expect(await guia.evaluate((e) => e.scrollWidth - e.clientWidth), `${titulo}: botones cortados`).toBeLessThanOrEqual(0);
      await page.screenshot({ path: `test-results/guia-${ancho}-${String(i).padStart(2, "0")}.png` });
      if (titulo.startsWith("¡Listo!")) break;
      titulos.push(titulo);
      rutas.add(new URL(page.url()).pathname);
      // Lo que se explica queda a la vista, no debajo de la explicacion
      const hueco = (await page.locator(".ring-white").boundingBox())!;
      const tapado = Math.max(0, Math.min(hueco.x + hueco.width, caja.x + caja.width) - Math.max(hueco.x, caja.x)) * Math.max(0, Math.min(hueco.y + hueco.height, caja.y + caja.height, alto) - Math.max(hueco.y, caja.y, 0));
      const visto = Math.max(1, hueco.width * (Math.min(alto, hueco.y + hueco.height) - Math.max(0, hueco.y)));
      expect(tapado / visto, `${titulo}: tapado`).toBeLessThan(0.75);
      const antes = titulo;
      await guia.getByRole("button", { name: /^(Siguiente|Ir a )/ }).click();
      await expect(guia.getByRole("heading")).not.toHaveText(antes, { timeout: 6000 });
    }
    expect([...rutas]).toEqual(["/", "/tarjetas", "/transacciones", "/ahorros", "/boletas", "/reportes", "/perfil"]);
    expect(titulos).toHaveLength(26);

    // Al terminar no queda nada ficticio: su cuenta vacia y el pedido de su plan
    await guia.getByRole("button", { name: "Empezar con mis datos" }).click();
    await expect(guia).toHaveCount(0);
    await expect(page.getByRole("dialog")).toContainText(/plan/i);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("region", { name: "Primeros pasos" })).toContainText("0 de 4 listos");
    await expect(page.getByRole("main")).not.toContainText(/Supermercado|Viaje a Cusco|3,800/);
    expect(await page.evaluate(() => JSON.stringify({ ...localStorage, ...sessionStorage }))).not.toMatch(/90000[123]|Supermercado|Viaje a Cusco/);
    await page.goto("/tarjetas");
    await expect(page.getByText("Aún no hay tarjetas ni billeteras")).toBeVisible();
    await page.waitForTimeout(600);
    await expect(guia).toHaveCount(0); // una sola vez
    expect([escritos, fallos]).toEqual([[], []]);
  });

test("recorrido: se toca de verdad, se puede saltar y no guarda nada", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const { base, escritos } = await cuentaNueva(page);
  await page.goto("/");
  const guia = page.locator('[role="dialog"][aria-labelledby="guia-titulo"]');
  await guia.getByRole("button", { name: "Empezar" }).click();
  await expect(guia).toContainText("Su dinero de un vistazo");
  await page.mouse.click(200, 200); // la pantalla de atras no responde
  await expect(guia).toContainText("Su dinero de un vistazo");
  for (const paso of ["Lo que tiene", "Cuándo pagar", "Elija qué tiempo ver"]) {
    await page.keyboard.press("ArrowRight");
    await expect(guia).toContainText(paso);
  }
  await page.waitForTimeout(500);
  const gastos = page.getByRole("region", { name: "Resumen del periodo" });
  const antes = await gastos.textContent();
  await page.getByRole("button", { name: "Año", exact: true }).click();
  await expect(guia).toContainText("¡Muy bien!");
  expect(await gastos.textContent()).not.toBe(antes);
  await guia.getByRole("button", { name: "Saltar sección" }).click();
  await expect(guia).toContainText("Aquí están sus tarjetas");
  await page.waitForTimeout(500);
  const wallet = (await page.getByRole("link", { name: "Wallet" }).boundingBox())!;
  await page.mouse.click(wallet.x + wallet.width / 2, wallet.y + 20); // tambien entra tocando el menu iluminado
  await expect(page).toHaveURL(/tarjetas/);
  await expect(guia).toContainText("Sus tarjetas y billeteras");
  await page.reload(); // a la mitad: vuelve a empezar
  await expect(guia).toContainText("¡Hola");
  await guia.getByRole("button", { name: "Saltar recorrido" }).click();
  await expect(guia).toHaveCount(0);
  // Lo que toco al probar no cambia sus preferencias
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("cf_ui")!).state.periodo)).toBe("month");

  // Quien ya tiene datos lo ve desde su perfil y vuelve a los suyos
  base.transacciones = [tx(1, comida, 77.7, "Mi compra real")];
  base["plan-mensual"] = { Ingreso: 2000, Gasto: 1000 };
  await page.goto("/perfil?ver=preferencias");
  await page.getByRole("button", { name: "Ver recorrido por la app" }).click();
  await guia.getByRole("button", { name: "Empezar" }).click();
  await expect(page.getByRole("main")).toContainText("Supermercado");
  await expect(page.getByRole("main")).not.toContainText("Mi compra real");
  await page.keyboard.press("Escape");
  await expect(page).toHaveURL(/perfil\?ver=preferencias/);
  await page.goto("/");
  await expect(page.getByRole("main")).toContainText("Mi compra real");
  await expect(page.getByRole("main")).not.toContainText("Supermercado");
  expect(escritos).toEqual([]);
});

test("primeros pasos: avanza con lo que registra y se oculta", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const { base } = await cuentaNueva(page);
  await page.addInitScript(() => { if (!localStorage.getItem("cf_ui")) localStorage.setItem("cf_ui", JSON.stringify({ state: { recorridoVisto: { 1: true } }, version: 0 })); });
  base["plan-mensual"] = { Ingreso: 2000, Gasto: 1000 };
  await page.goto("/");
  const lista = page.getByRole("region", { name: "Primeros pasos" });
  await expect(lista).toContainText("1 de 4 listos");
  await lista.getByRole("button", { name: "Registre su primer gasto" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  base.transacciones = [tx(1, comida, 10, "Mercado")];
  await page.reload();
  await expect(lista).toContainText("2 de 4 listos");
  await lista.getByRole("button", { name: "Ocultar" }).click();
  await page.reload();
  await expect(page.getByText("Movimientos recientes")).toBeVisible();
  await expect(lista).toHaveCount(0);
});

test("otros gastos: el motivo pone la categoria y se clasifican juntos", async ({ page }) => {
  await conSesion(page);
  const otros = { ...comida, Id: 77, Nombre: "Otros gastos" };
  const transporte = { ...comida, Id: 78, Nombre: "Transporte" };
  const alimentacion = { ...comida, Id: 79, Nombre: "Alimentacion" };
  const yape = (id: number, monto: number, nombre: string, Motivo: string | null) => ({ ...tx(id, otros, monto, nombre), TarjetaId: 5, Motivo });
  let lista = [yape(1, 1.5, "PERSONA A", "Movilidad mototaxi"), yape(2, 1.5, "PERSONA B", "Movilidad mototaxi"), yape(3, 1.5, "PERSONA C", "Movilidad mototaxi"), yape(4, 1.5, "PERSONA D", null), yape(5, 48, "PERSONA E", "Regalo"), yape(6, 12, "PERSONA F", null)];
  await page.route("**/api/categorias", (r) => r.fulfill({ json: [sueldo, alimentacion, transporte, otros] }));
  await page.route("**/api/tarjetas", (r) => r.fulfill({ json: [{ Id: 5, Banco: "Yape", Alias: "Personal", Tipo: "B", Ultimos4: null, Marca: null, Moneda: "PEN", Fondos: null, VinculadaId: null, Cuentas: [], NumerosAnteriores: [] }] }));
  await page.route("**/api/transacciones", (r) => r.fulfill({ json: lista }));
  let enviado: Record<string, unknown> = {};
  await page.route("**/api/transacciones/6", (r) => { enviado = r.request().postDataJSON(); return r.fulfill({ json: {} }); });
  const clasificados: { Ids: number[]; CategoriaId: number; Motivo?: string }[] = [];
  await page.route("**/api/transacciones/clasificar", (r) => {
    const c = r.request().postDataJSON();
    clasificados.push(c);
    lista = lista.map((t) => (c.Ids.includes(t.Id) ? { ...t, Motivo: t.Motivo ?? c.Motivo, categoria: transporte } : t));
    return r.fulfill({ json: { clasificados: c.Ids.length } });
  });
  await page.goto("/transacciones");

  // Al escribir el motivo se elige sola; si la persona elige otra, se respeta
  await page.getByRole("button", { name: "Poner motivo del gasto a PERSONA F" }).click();
  const motivo = page.getByRole("dialog");
  await motivo.getByLabel("Motivo").fill("Almuerzo");
  await expect(motivo.getByLabel("Categoría")).toContainText("Alimentacion");
  await motivo.getByLabel("Motivo").fill("Movilidad");
  await expect(motivo.getByLabel("Categoría")).toContainText("Transporte");
  await motivo.getByLabel("Categoría").click();
  await page.getByRole("option", { name: "Alimentacion" }).click();
  await motivo.getByLabel("Motivo").fill("Movilidad bus");
  await expect(motivo.getByLabel("Categoría")).toContainText("Alimentacion");
  await motivo.getByRole("button", { name: "Guardar" }).click();
  await expect(motivo).toBeHidden();
  expect(enviado).toMatchObject({ CategoriaId: 79, Motivo: "Movilidad bus" });

  await expect(page.getByText("4 gastos de «Otros gastos» pueden tener su categoría")).toBeVisible();
  await page.getByRole("button", { name: "Clasificar", exact: true }).click();
  const dialogo = page.getByRole("dialog", { name: "Clasificar gastos" });
  await expect(dialogo.getByRole("button", { name: "Clasificar 3" })).toBeEnabled(); // lo supuesto y el regalo, sin marcar
  for (const ancho of [320, 1280]) {
    await page.setViewportSize({ width: ancho, height: 900 });
    await page.waitForTimeout(400);
    expect(await dialogo.evaluate((e) => e.scrollWidth <= e.clientWidth), String(ancho)).toBe(true);
    await page.screenshot({ path: `test-results/clasificar-${ancho}.png` });
  }
  await dialogo.getByRole("region", { name: "Sin motivo, parecidos a esos" }).getByRole("checkbox").check();
  await dialogo.getByRole("button", { name: "Clasificar 4" }).click();
  await expect(page.getByText("4 gastos clasificados")).toBeVisible();
  expect(clasificados).toEqual([{ Ids: [1, 2, 3], CategoriaId: 78 }, { Ids: [4], CategoriaId: 78, Motivo: "Movilidad mototaxi" }]);
  await expect(page.getByRole("button", { name: "Clasificar", exact: true })).toHaveCount(0);
});

test("clasificar: con una tarjeta elegida, el aviso y la ventana cuentan solo lo suyo", async ({ page }) => {
  await conSesion(page);
  const otros = { ...comida, Id: 77, Nombre: "Otros gastos" };
  const transporte = { ...comida, Id: 78, Nombre: "Transporte" };
  const t = (Id: number, Banco: string, Tipo: string) => ({ Id, Banco, Alias: "Demo", Tipo, Ultimos4: null, Marca: null, Moneda: "PEN", Fondos: null, VinculadaId: null, Cuentas: [], NumerosAnteriores: [] });
  const de = (id: number, TarjetaId: number | null, Motivo: string | null) => ({ ...tx(id, otros, 2, `PERSONA ${id}`), TarjetaId, Motivo });
  await page.route("**/api/categorias", (r) => r.fulfill({ json: [sueldo, transporte, otros] }));
  await page.route("**/api/tarjetas", (r) => r.fulfill({ json: [t(5, "Yape", "B"), t(6, "Banco Demo", "D"), t(7, "Banco Vacio", "D")] }));
  await page.route("**/api/transacciones", (r) => r.fulfill({ json: [de(1, 5, "Movilidad mototaxi"), de(2, 5, "Movilidad mototaxi"), de(3, 6, "Movilidad mototaxi"), de(4, null, "Movilidad mototaxi")] }));
  await page.goto("/transacciones");
  const aviso = page.getByText("de «Otros gastos»");
  const elegir = (nombre: string) => page.getByRole("region", { name: "Gasto por tarjeta" }).getByRole("button", { name: nombre }).click();
  await expect(aviso).toHaveText("4 gastos de «Otros gastos» pueden tener su categoría");
  await elegir("Yape");
  await expect(aviso).toHaveText(/^2 gastos de «Otros gastos» pueden tener su categoría · .*Yape/);
  await page.getByRole("button", { name: "Clasificar", exact: true }).click();
  const dialogo = page.getByRole("dialog", { name: "Clasificar gastos" });
  await expect(dialogo).toContainText("2 gastos · S/ 4.00");
  await dialogo.getByRole("button", { name: "Cancelar" }).click();
  await elegir("Banco Demo");
  await expect(aviso).toHaveText(/^1 gasto de «Otros gastos» puede tener su categoría · .*Banco Demo/);
  await elegir("Sin tarjeta");
  await expect(aviso).toHaveText("1 gasto de «Otros gastos» puede tener su categoría · Sin tarjeta");
  await elegir("Banco Vacio");
  await expect(aviso).toHaveCount(0);
  await elegir("Banco Vacio");
  await expect(aviso).toHaveText("4 gastos de «Otros gastos» pueden tener su categoría");
});

test("mi perfil: los textos no quedan en columnas delgadas en ningun ancho", async ({ page }) => {
  await conSesion(page);
  await page.route("**/api/telegram", (r) => r.fulfill({ json: { Disponible: true, Conectado: true, Bot: "pruebabot", Error: null } }));
  await page.goto("/perfil?ver=conexiones");
  for (const ancho of [375, 768, 1024, 1280, 1600]) {
    await page.setViewportSize({ width: ancho, height: 900 });
    for (const titulo of ["Telegram", "Avisos de su banco"]) {
      const caja = await page.getByRole("region", { name: titulo }).getByRole("heading", { name: titulo }).locator("..").boundingBox();
      expect(caja!.height, `${titulo} a ${ancho}`).toBeLessThan(110);
    }
    await page.waitForTimeout(400);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    await page.screenshot({ path: `test-results/perfil-${ancho}.png`, fullPage: true });
  }
});

test("telegram: cada persona conecta su chat desde Mi perfil y lo puede quitar", async ({ page }) => {
  await conSesion(page);
  let estado = { Disponible: false, Bot: null as string | null, Conectado: false, Error: null };
  await page.route("**/api/telegram", (r) => {
    if (r.request().method() === "DELETE") estado = { ...estado, Conectado: false };
    return r.fulfill({ json: r.request().method() === "DELETE" ? { mensaje: "Listo" } : estado });
  });
  await page.route("**/api/telegram/enlace", (r) => r.fulfill({ json: { Enlace: "https://t.me/pruebabot?start=abc" } }));
  await page.goto("/perfil?ver=conexiones");
  const tarjeta = page.getByRole("region", { name: "Telegram" });
  await expect(tarjeta).toContainText("No disponible");
  await expect(tarjeta).not.toContainText(/TELEGRAM_BOT|\.env/);
  estado = { ...estado, Disponible: true, Bot: "pruebabot" };
  await page.reload();
  await tarjeta.getByRole("button", { name: "Conectar" }).click();
  await expect(tarjeta.getByRole("link", { name: "Abrir Telegram" })).toHaveAttribute("href", "https://t.me/pruebabot?start=abc");
  for (const ancho of [320, 1920]) {
    await page.setViewportSize({ width: ancho, height: 900 });
    await tarjeta.scrollIntoViewIfNeeded();
    await page.waitForTimeout(400);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    await page.screenshot({ path: `test-results/telegram-${ancho}.png` });
  }
  estado = { ...estado, Conectado: true };
  await page.reload();
  await expect(tarjeta).toContainText("Conectado. Escríbale");
  await tarjeta.getByText("Qué puede escribirle").click();
  await expect(tarjeta.getByText("«pagué 200 de la Gold»")).toBeVisible();
  for (const ancho of [1280, 375]) {
    await page.setViewportSize({ width: ancho, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    await tarjeta.screenshot({ path: `test-results/telegram-pedidos-${ancho}.png` });
  }
  await tarjeta.getByRole("button", { name: "Desconectar" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Desconectar" }).click();
  await expect(page.getByText("Telegram desconectado")).toBeVisible();
  await expect(tarjeta.getByRole("button", { name: "Conectar" })).toBeVisible();
});

test("me cambiaron la tarjeta: sigue siendo la misma y muestra lo que fue", async ({ page }) => {
  await conSesion(page);
  const r = page.waitForResponse("**/api/tarjetas");
  await page.goto("/tarjetas");
  const lista = (await (await r).json()) as { Id: number; Tipo: string; Alias: string; Ultimos4: string; Cambios?: object[] }[];
  const una = lista.find((t) => t.Tipo === "C")!;
  const antes = { ...una };
  const enviados: Record<string, unknown>[] = [];
  await page.route("**/api/tarjetas", (x) => (x.request().method() === "GET" ? x.fulfill({ json: lista }) : x.fallback()));
  await page.route(/\/api\/tarjetas\/\d+\/cambios(\/\d+)?$/, (x) => {
    if (x.request().method() === "DELETE") Object.assign(una, antes, { Cambios: [] });
    else {
      const c = x.request().postDataJSON();
      enviados.push(c);
      Object.assign(una, { Alias: c.Alias, Ultimos4: c.Ultimos4, Cambios: [{ Id: 7, Alias: antes.Alias, Ultimos4: antes.Ultimos4, Hasta: c.Fecha }] });
    }
    return x.fulfill({ json: { mensaje: "Listo" } });
  });
  await page.goto(`/tarjetas?tarjeta=${una.Id}`);
  await expect(page.getByText("Historial de esta tarjeta")).toHaveCount(0);
  await page.getByRole("button", { name: "Me cambiaron la tarjeta" }).click();
  const dialogo = page.getByRole("dialog");
  await dialogo.getByLabel("Tarjeta nueva").fill("Platinum");
  await dialogo.getByLabel("Sus últimos 4 dígitos").fill("9876");
  await page.waitForTimeout(300);
  await page.screenshot({ path: "test-results/cambio-dialogo.png" });
  await dialogo.getByRole("button", { name: "Guardar cambio" }).click();
  await expect(dialogo).toBeHidden();
  expect(enviados).toEqual([expect.objectContaining({ Alias: "PLATINUM", Ultimos4: "9876", Fecha: hoy })]);
  const historial = page.getByRole("region", { name: "Historial de esta tarjeta" });
  await expect(historial.getByRole("listitem")).toHaveCount(2);
  await expect(historial.getByRole("listitem").first()).toContainText("9876");
  await expect(historial.getByRole("listitem").last()).toContainText(antes.Ultimos4);
  for (const ancho of [320, 1920]) {
    await page.setViewportSize({ width: ancho, height: 1000 });
    await historial.scrollIntoViewIfNeeded();
    await page.waitForTimeout(400);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    await page.screenshot({ path: `test-results/cambio-${ancho}.png` });
  }
  await historial.getByRole("button", { name: "Deshacer" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Deshacer" }).click();
  await expect(historial).toHaveCount(0);
});

test("inicio: cuatro preguntas arriba, en celular, tableta y PC", async ({ page }) => {
  test.slow();
  const errores: string[] = [];
  page.on("pageerror", (e) => errores.push(e.message));
  await conSesion(page);
  await conPagos(page);
  const ayer = new Date(Date.now() - 86_400_000).toLocaleDateString("sv-SE");
  const deCuenta = { ...tx(8, comida, 50, "Farmacia"), TarjetaId: 1 };
  let Tarjetas: object = { 1: { cierres: [{ hasta: ayer, total: 12345.6 }], pagos: [] } };
  await page.route("**/api/transacciones", (r) => r.fulfill({ json: [...(DATOS.transacciones as object[]), deCuenta] }));
  await page.route("**/api/estados-tarjeta", (r) => r.fulfill({ json: { Disponible: true, Tarjetas } }));
  await page.route("**/api/plan-mensual", (r) => r.fulfill({ json: { Sueldo: null, Descuentos: [], IngresoMes: 5000, Boleta: null, Ingreso: 5000, Gasto: 3000 } }));
  await page.goto("/");
  const pregunta = (name: string) => page.getByRole("region", { name });
  await expect(pregunta("¿Cuánto tengo?")).toContainText("S/ 12,295.60"); // el saldo del banco menos lo gastado despues
  await expect(pregunta("¿Cuánto me queda este mes?")).toContainText("S/ 1,363.60");
  await page.getByRole("button", { name: "Ver detalle: ¿Cuánto me queda este mes?" }).click(); // el detalle no satura la pantalla
  await expect(page.getByRole("dialog")).toContainText(/Puede gastar al mes.*3,000\.00.*Gastó este mes.*1,636\.40.*Por día/);
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Ver detalle: ¿Cuánto tengo?" }).click();
  await expect(page.getByRole("dialog")).toContainText("Saldo del banco al");
  await page.waitForTimeout(300);
  await page.screenshot({ path: "test-results/preguntas-detalle.png" });
  await page.keyboard.press("Escape");
  await expect(pregunta("¿Cuándo pago?").getByRole("listitem")).toHaveCount(3);
  await expect(pregunta("¿Cuánto debo?")).toContainText("Por confirmar"); // sin consumos no dice S/ 0.00
  await page.getByRole("button", { name: "Semana", exact: true }).click(); // el periodo no cambia las preguntas
  await expect(pregunta("¿Cuánto me queda este mes?")).toContainText("S/ 1,363.60");
  for (const tema of ["claro", "oscuro"]) {
    for (const [ancho, alto] of [[320, 700], [390, 844], [768, 1024], [1440, 900]]) {
      await page.setViewportSize({ width: ancho, height: alto });
      await page.waitForTimeout(300);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), `${tema} ${ancho}`).toBeLessThanOrEqual(0);
      await page.screenshot({ path: `test-results/preguntas-${tema}-${ancho}.png` });
    }
    if (tema === "claro") await oscurecer(page);
  }
  // Sin saldo conocido lleva a subir el estado de cuenta; sin plan usa lo recibido
  Tarjetas = {};
  await page.route("**/api/plan-mensual", (r) => r.fulfill({ json: { Ingreso: null, Gasto: null } }));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  await page.getByRole("dialog", { name: "Arme su plan del mes" }).getByRole("button", { name: "Ahora no" }).click();
  await expect(pregunta("¿Cuánto me queda este mes?")).toContainText("S/ 2,863.60");
  await page.screenshot({ path: "test-results/preguntas-sin-saldo.png" });
  await pregunta("¿Cuánto tengo?").getByRole("link", { name: "Subir estado" }).click();
  await expect(page).toHaveURL(/tarjeta=1$/);
  expect(errores).toEqual([]);
});
