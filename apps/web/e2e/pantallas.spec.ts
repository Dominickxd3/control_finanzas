/* Pantallas con la API simulada: no toca la base de datos. */
import { expect, test, type Page } from "@playwright/test";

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
  boletas: [],
  "metas-ahorro": [{ Id: 1, Nombre: "Laptop", MontoObjetivo: 4000, MontoActual: 1500, FechaLimite: null, Progreso: 37.5 }],
  tarjetas: [
    { Id: 1, Banco: "BBVA", Alias: "Azul", Tipo: "D", Ultimos4: "4821", Marca: "MASTERCARD", Moneda: "PEN", LineaCredito: null, DiaCorte: null, DiaPago: null },
    { Id: 4, Banco: "Scotiabank", Alias: "Viajes", Tipo: "C", Ultimos4: "3005", Marca: "AMEX", Moneda: "USD", LineaCredito: 3000, DiaCorte: 12, DiaPago: 7 },
    { Id: 3, Banco: "BCP", Alias: "BCP LATAM PASS GOLD", Tipo: "C", Ultimos4: "5520", Marca: "VISA", Moneda: "PEN", LineaCredito: 5000, DiaCorte: 15, DiaPago: 9 },
    { Id: 2, Banco: "Interbank", Alias: "Compras", Tipo: "C", Ultimos4: "0937", Marca: "VISA", Moneda: "PEN", LineaCredito: 8000, DiaCorte: 10, DiaPago: 5 },
  ],
};

/** PDF minimo con texto en posiciones dadas: [x, y, texto] */
function pdf(textos: [number, number, string][]) {
  const cuerpo = textos.map(([x, y, t]) => `BT /F1 10 Tf ${x} ${y} Td (${t.replace(/[()\\]/g, "\\$&")}) Tj ET`).join("\n");
  const objetos = [
    "<< /Type /Catalog /Pages 2 0 R >>", "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 600 800] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${cuerpo.length} >>\nstream\n${cuerpo}\nendstream`, "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let s = "%PDF-1.4\n";
  const donde = objetos.map((o, i) => { const en = s.length; s += `${i + 1} 0 obj\n${o}\nendobj\n`; return en; });
  const xref = s.length;
  s += `xref\n0 6\n0000000000 65535 f \n${donde.map((d) => `${String(d).padStart(10, "0")} 00000 n \n`).join("")}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return { name: "prueba.pdf", mimeType: "application/pdf", buffer: Buffer.from(s, "latin1") };
}

async function conSesion(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem("cf_token", "prueba");
    localStorage.setItem("cf_user", JSON.stringify({ id: 1, nombre: "Usuario Demo", email: "demo@ejemplo.test" }));
  });
  await page.route("**/api/**", (route) => {
    const recurso = new URL(route.request().url()).pathname.split("/")[2];
    if (recurso === "events") return route.fulfill({ status: 200, contentType: "text/event-stream", body: "" });
    return route.fulfill({ json: DATOS[recurso] ?? {} });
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

test("menu lateral en movil se cierra al elegir una opcion", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await conSesion(page);
  await page.goto("/");
  await page.getByRole("button", { name: "Abrir menú" }).click();
  const menu = page.getByRole("navigation", { name: "Módulos" });
  await expect(menu).toBeVisible();
  await page.waitForTimeout(400);
  await page.screenshot({ path: "test-results/menu-movil.png" });
  await menu.getByRole("link", { name: "Metas de Ahorro" }).click();
  await expect(page).toHaveURL(/\/ahorros$/);
  await expect(menu).toBeHidden();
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
  expect((await envio).postDataJSON()).toEqual({ Email: "demo@ejemplo.test", Password: "clave-de-prueba" });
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
  await expect(page.getByRole("status").filter({ hasText: "Solicitud enviada" })).toBeVisible();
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
  await expect(mes).toContainText("Le quedan S/ 1,413.60 este mes");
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
  await page.getByRole("button", { name: "Cambiar" }).click();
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
  const consumo = page.getByRole("region", { name: "Consumo de la tarjeta" });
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
  await expect(consumo).toContainText("5 % de su línea");
  await page.waitForTimeout(500);
  await page.screenshot({ path: "test-results/tarjeta-usada.png", fullPage: true });
});

test("por pagar: cada tarjeta dice cuanto pagar, sus cuotas, y avisa en la campana hasta que se paga", async ({ page }) => {
  await page.clock.install({ time: new Date(2027, 0, 5, 10) }); // 7 dias antes del 12
  await conSesion(page);
  const compra = (Id: number, Fecha: string, Monto: number, Descripcion: string, TarjetaId: number) => ({ ...tx(Id, comida, Monto, Descripcion), Fecha: `${Fecha}T00:00:00.000Z`, TarjetaId });
  const base = (DATOS.tarjetas as object[])[3];
  await page.route("**/api/tarjetas", (r) => r.fulfill({ json: [
    { ...base, Id: 1, Ultimos4: "2468", DiaCorte: 25, DiaPago: 12 }, { ...base, Id: 2, Ultimos4: "1357", DiaCorte: 25, DiaPago: 22 }, { ...base, Id: 3, Ultimos4: "1111", DiaCorte: null, DiaPago: null },
  ] }));
  await page.route("**/api/transacciones", (r) => r.fulfill({ json: [compra(1, "2026-12-19", 191, "UBER", 1), compra(2, "2026-12-27", 15, "WONG", 1), compra(3, "2026-11-13", 80.50, "TIENDA A 05/12", 2)] }));
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");
  const inicio = page.getByRole("region", { name: "Próximos pagos" });
  await expect(inicio).toContainText("S/ 271.50");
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
  await expect(aviso).toContainText("•• 1357, S/ 80.50");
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
  await expect(page.getByRole("region", { name: "Gasto por mes" }).getByRole("listitem")).toHaveCount(6);
  await expect(cuotas).toBeHidden(); // sin cuotas no aparece
  await page.getByRole("button", { name: /1357/ }).first().click({ position: { x: 60, y: 20 } });
  await expect(cuotas).toContainText("TIENDA A");
  await expect(cuotas).toContainText("Cuota 6 de 12");
  await expect(cuotas).toContainText("Quedan 6 más: S/ 483.00");
  await expect(page.getByRole("region", { name: "Cuotas de los próximos meses" }).getByRole("listitem")).toHaveText(["81Ene", "81Feb", "81Mar", "81Abr", "81May", "81Jun", "81Jul"]);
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
  await pago.getByLabel("¿Cuánto pagó en total?").fill("90.80");
  await pago.getByRole("button", { name: "Guardar" }).click();
  await expect(pago).toContainText("S/ 100.20");
  await page.reload(); // se recuerda
  await expect(pago).toContainText(/Ya pagó\s*-S\/.90\.80/);
  await page.clock.setSystemTime(new Date(2027, 0, 12, 10));
  await page.reload();
  await campana.click();
  await expect(page.getByRole("dialog", { name: "Notificaciones" })).toContainText("Su tarjeta vence hoy");
  await page.keyboard.press("Escape");
  await pago.getByRole("button", { name: /Cambiar lo pagado/ }).click();
  await pago.getByLabel("¿Cuánto pagó en total?").fill("191.00");
  await pago.getByRole("button", { name: "Guardar" }).click();
  await expect(pago).toContainText("Pagada");
  await campana.click();
  await expect(page.getByRole("dialog", { name: "Notificaciones" })).not.toContainText("Su tarjeta vence");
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
  await expect(dialogo.getByRole("listitem")).toHaveCount(5);
  await expect(dialogo.getByRole("alert")).toContainText("•• 1111");
  await expect(dialogo.getByLabel("Registrar MERCADO CENTRAL")).not.toBeChecked();
  await expect(dialogo.getByLabel("Registrar PAGO RECIBIDO GRACIAS")).not.toBeChecked();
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
  await expect(destino).toHaveValue(String(otra.Id));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(300);
  await page.screenshot({ path: "test-results/importar-otra-390.png" });
  await page.setViewportSize({ width: 1280, height: 720 });
  await dialogo.getByRole("button", { name: "Registrar gastos" }).click();
  await expect(dialogo).toBeHidden();
  // Se puede corregir a mano
  await subir(una.Id, otra.Ultimos4);
  await destino.selectOption(String(una.Id));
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
  await expect(dialogo.getByLabel(/Se registrará en/)).toHaveValue(String(una.Id));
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

test("estado de cuenta: resta el pago de consumos anteriores y avisa al guardar", async ({ page }) => {
  await conSesion(page);
  const enviados: { Movimientos: { Monto: number }[] }[] = [];
  await page.route("**/api/transacciones/importar", (r) => { enviados.push(r.request().postDataJSON()); return r.fulfill({ status: 201, json: { guardados: 3 } }); });
  await page.goto("/tarjetas");
  await page.getByRole("button", { name: "Importar estado de cuenta" }).click();
  const dialogo = page.getByRole("dialog");
  const filas: [string, string, string][] = [["28/11/2024", "PAGO DE TARJETA IO", "150.40-"], ["22/12/2024", "PAGO DE TARJETA IO", "90.80-"], ["01/12/2024", "UBER RIDES", "85.80"], ["19/12/2024", "UBER RIDES", "5.00"]];
  await dialogo.getByLabel("Elegir archivo PDF").setInputFiles(pdf(filas.flatMap(([f, d, m], i) => [[40, 720 - i * 20, f], [120, 720 - i * 20, d], [398, 720 - i * 20, m]] as [number, number, string][])));
  const pagos = dialogo.getByLabel("Registrar PAGO DE TARJETA IO");
  await expect(pagos.nth(0)).toBeChecked();
  await expect(pagos.nth(1)).not.toBeChecked();
  await expect(dialogo).toContainText("S/ 241.20 en 3 de 4");
  await expect(dialogo.getByLabel("Monto en soles de UBER RIDES").nth(1)).toHaveValue("5.00");
  await page.waitForTimeout(300);
  await page.screenshot({ path: "test-results/importar-pagos.png" });
  for (const [n, i] of [["PAGO DE TARJETA IO", 0], ["UBER RIDES", 0], ["UBER RIDES", 1]] as const) await dialogo.getByLabel(`Categoría de ${n}`).nth(i).selectOption("3");
  await dialogo.getByRole("button", { name: "Registrar gastos" }).click();
  const alerta = page.locator("[data-sonner-toast]");
  await expect(alerta).toContainText("3 gastos registrados");
  await expect(alerta).toContainText("S/ 241.20");
  expect(enviados[0].Movimientos.map((m) => m.Monto)).toEqual([150.40, 85.8, 5]);
  await page.waitForTimeout(500);
  await page.screenshot({ path: "test-results/alerta.png" });
  await page.setViewportSize({ width: 375, height: 812 });
  await page.evaluate(() => document.documentElement.classList.add("dark"));
  await page.waitForTimeout(500);
  await page.screenshot({ path: "test-results/alerta-movil.png" });
});

test("transacciones: filtra por mes y recalcula el total", async ({ page }) => {
  await conSesion(page);
  const vieja = { ...tx(9, comida, 50, "Cena de febrero"), Fecha: "2024-02-29T00:00:00.000Z" };
  await page.route("**/api/transacciones", (r) => r.fulfill({ json: [...(DATOS.transacciones as object[]), vieja] }));
  await page.goto("/transacciones");
  const mes = page.getByLabel("Mes", { exact: true });
  const anio = page.getByLabel("Año", { exact: true });
  await expect(mes).toHaveValue(hoy.slice(5, 7)); // empieza en el mes actual
  await expect(anio).toHaveValue(hoy.slice(0, 4));
  await expect(page.getByRole("button", { name: "Todas (3)" })).toBeVisible();
  await expect(page.getByText("Cena de febrero")).toBeHidden();
  await anio.selectOption("2025");
  await mes.selectOption("Enero");
  await expect(page.getByText("No hay transacciones en enero de 2025.")).toBeVisible();
  await anio.selectOption("2024"); // solo aparece porque tiene movimientos
  await mes.selectOption("Febrero");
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
  await anio.selectOption(hoy.slice(0, 4));
  await mes.selectOption("");
  await expect(page.getByRole("button", { name: "Todas (3)" })).toBeVisible();
  await expect(resumen).toContainText(`Todo ${hoy.slice(0, 4)}`);
  await expect(resumen).toContainText("2,913.60");
  await mes.selectOption(hoy.slice(5, 7));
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
  await expect(tarjetas.nth(0)).toContainText(/5520.*S\/ 450\.00.*75 %/);
  await expect(tarjetas.nth(1)).toContainText(/0937.*S\/ 100\.00.*17 %/);
  await expect(tarjetas.nth(2)).toContainText(/Sin tarjeta.*S\/ 50\.00.*8 %/);
  await expect(gasto.getByRole("button", { name: /4821/ })).toContainText(/S\/ 0\.00.*0 %/);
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
  await expect(gasto.getByRole("listitem").first()).toContainText(/1012.*S\/ 90\.00/);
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
  const mes = page.getByLabel("Mes", { exact: true });
  await expect(mes).toHaveValue("01");
  const anio = page.getByLabel("Año", { exact: true });
  await expect(anio).toHaveValue("2027");
  await expect(anio.locator("option")).toHaveText(["2027", "2026", "2025"]);
  await expect(mes.locator("option", { hasText: "Enero" })).toHaveCount(1);
  await anio.selectOption("2025");
  await expect(mes.locator("option")).toHaveCount(13);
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
  await expect(dialogo).toContainText("No se registró en automático porque hay consumos en dólares");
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
  await expect(page.getByText(/S\/ 50\.64 menos que en enero/)).toBeVisible();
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
  await expect(page.getByText("Ejecute database/005_ingreso_mensual.sql")).toBeVisible({ timeout: 15000 });
  await expect(page.getByRole("dialog")).toBeHidden();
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
  await page.goto("/perfil");
  const interruptor = page.getByRole("switch", { name: "Avisos por correo" });
  await expect(page.getByText("Por configurar")).toBeVisible();
  await expect(interruptor).toHaveCount(0);
  await page.getByText("Cómo activarlos").click();
  await expect(page.getByText("SMTP_HOST=smtp.gmail.com")).toBeVisible();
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

test("el disponible incluye periodos anteriores", async ({ page }) => {
  await conSesion(page);
  const antiguo = { ...tx(9, sueldo, 1000, "Antiguo"), Fecha: "2020-01-15T05:00:00.000Z" };
  await page.route("**/api/transacciones", (r) => r.fulfill({ json: [...(DATOS.transacciones as object[]), antiguo] }));
  await page.goto("/");
  await expect(page.getByText("S/ 3,913.60")).toBeVisible();
  await expect(page.getByText("En el periodo: S/ 2,913.60")).toBeVisible();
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
  expect(nav.y + nav.height).toBeLessThanOrEqual(844 - 34);
  expect((await page.getByRole("button", { name: "Abrir menú" }).boundingBox())!.y).toBeGreaterThanOrEqual(47);
  await page.waitForTimeout(400);
  await page.screenshot({ path: "test-results/pwa-iphone.png" });
  // El ultimo boton no queda tapado por la barra
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  const ultimo = (await page.getByRole("button", { name: /^Eliminar/ }).boundingBox())!;
  expect(ultimo.y + ultimo.height).toBeLessThanOrEqual(nav.y);
  await page.getByRole("button", { name: "Abrir menú" }).click();
  await page.waitForTimeout(400);
  await page.screenshot({ path: "test-results/pwa-menu.png" });
});
