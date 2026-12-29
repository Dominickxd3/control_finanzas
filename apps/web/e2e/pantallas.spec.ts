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
  await page.getByLabel("Banco").fill("Banco de ejemplo");
  await page.getByLabel("Alias").fill("Viajes");
  await page.getByLabel("Últimos 4 dígitos").fill("1111");
  await page.getByLabel("Marca (opcional)").selectOption("VISA");
  const envio = page.waitForRequest((r) => r.method() === "POST" && r.url().endsWith("/api/tarjetas"));
  await page.getByRole("button", { name: "Agregar tarjeta" }).click();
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
  await expect(page.getByRole("heading", { name: "Agregar tarjeta" })).toBeVisible();
  await page.getByRole("button", { name: "Editar Compras" }).click();
  await page.getByRole("button", { name: "Cancelar" }).click();
  await expect(page.getByLabel("Banco")).toHaveValue("");
});

test("menu lateral: se contrae, lo recuerda y cierra la sesion", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await conSesion(page);
  await page.goto("/transacciones");
  const menu = page.getByRole("navigation", { name: "Módulos" });
  await expect(menu.getByRole("link", { name: "Transacciones" })).toHaveCSS("background-color", "rgb(0, 0, 0)");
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
  await expect(page.getByText("Interbank •• 0937")).toBeVisible();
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
  await expect(page.getByRole("heading", { name: "Enero De 2026" }).or(page.getByRole("heading", { name: "Enero de 2026" }))).toBeVisible();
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
  const banco = page.getByLabel("Banco");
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
  await expect(icono).toHaveCSS("background-color", "rgb(228, 228, 231)");
  await expect(icono).toHaveCSS("color", "rgb(24, 24, 27)");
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
