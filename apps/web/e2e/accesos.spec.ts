/* Conexion, borradores, reportes, Google y control de accesos, con la API simulada. */
import { readFileSync } from "node:fs";
import { expect, test, type Page, type Route } from "@playwright/test";
import { elegirMes } from "./elegir";
import { pdfDe } from "./pdf";

const hoy = new Date().toLocaleDateString("sv-SE");
const categorias = [{ Id: 1, Nombre: "Sueldo", Tipo: "I", Icono: null, Color: "#16734b" }, { Id: 2, Nombre: "Alimentacion", Tipo: "G", Icono: null, Color: "#1e3a8a" }];
const tx = (Id: number, c: number, Monto: number, Descripcion: string, TarjetaId: number | null = null) =>
  ({ Id, UsuarioId: 1, CategoriaId: categorias[c].Id, Monto, Fecha: `${hoy}T00:00:00.000Z`, Descripcion, TarjetaId, categoria: categorias[c] });
const persona = (Id: number, Nombre: string, Estado: string, extra = {}) =>
  ({ Id, Nombre, Email: `persona${Id}@ejemplo.test`, FechaCreacion: `${hoy}T15:00:00.000Z`, Estado, Rol: "U", Bloqueados: [], UltimoIngreso: null, Sesiones: 0, ...extra });
const ingreso = (Id: number, UsuarioId: number, extra = {}) => ({
  Id, UsuarioId, Fecha: new Date().toISOString(), Resultado: "INGRESO", Metodo: "C", Ip: "192.0.2.10", Latitud: null, Longitud: null, PrecisionM: null, SinUbicacion: null, CerradaEn: null,
  Navegador: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36", ...extra,
});
const perfil = { id: 1, nombre: "Usuario Demo", email: "demo@ejemplo.test", admin: false, bloqueados: [] as string[], pedirUbicacion: false };

const configuracion = (extra = {}) => ({
  Medios: [{ Banco: "BCP", Tipo: "C", Ultimos4: "1111", Marca: "VISA", SinFechas: true }, { Banco: "Yape", Tipo: "B", Ultimos4: null, Marca: null, SinFechas: false }],
  Cantidades: { Movimientos: 124, Estados: 8, Boletas: 7, Avisos: 31 }, Telegram: true, Correo: false, Ingreso: "G", Fallidos: 2,
  Soporte: { Disponible: true, Registro: [] }, ...extra,
});

async function preparar(page: Page, datos: Record<string, unknown> = {}) {
  await page.addInitScript(() => {
    localStorage.setItem("cf_token", "prueba");
    localStorage.setItem("cf_user", JSON.stringify({ id: 1, nombre: "Usuario Demo", email: "demo@ejemplo.test" }));
  });
  const todo: Record<string, unknown> = {
    transacciones: [tx(1, 0, 2000, "Sueldo"), tx(2, 1, 350.5, "Mercado", 1), tx(3, 1, 49.5, "Panadería")], categorias, boletas: [], "importaciones/plantillas": [], "metas-ahorro": [],
    tarjetas: [{ Id: 1, Banco: "BCP", Alias: "ORO", Tipo: "C", Ultimos4: "1111", Marca: "VISA", Moneda: "PEN", LineaCredito: null, DiaCorte: null, DiaPago: null }],
    "plan-mensual": { Ingreso: 2000, Gasto: 1000 }, "auth/perfil": perfil, ...datos,
  };
  await page.route("**/api/**", (route) => {
    const ruta = new URL(route.request().url()).pathname.replace("/api/", "");
    if (ruta === "events") return route.fulfill({ status: 200, contentType: "text/event-stream", body: "" });
    return route.fulfill({ json: todo[ruta] ?? {} });
  });
}

const sinDesborde = async (page: Page, nombre: string) => {
  for (const [ancho, alto] of [[375, 812], [768, 1024], [1912, 920], [1280, 800]]) {
    await page.setViewportSize({ width: ancho, height: alto });
    await page.waitForTimeout(300);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), `${nombre} ${ancho}`).toBeLessThanOrEqual(0);
    await page.screenshot({ path: `test-results/${nombre}-${ancho}.png` });
  }
};

test("con el servicio detenido se ve la pagina en mantenimiento; al volver se abre sola con lo nuevo", async ({ page }) => {
  await preparar(page);
  await page.route("**/api/transacciones", (r) => r.fulfill({ json: [tx(1, 0, 2000, "Sueldo")] }));
  await page.goto("/transacciones");
  await expect(page.getByText("1 movimiento ·")).toBeVisible();
  await page.getByRole("button", { name: "Nueva transacción" }).click();
  await page.getByLabel("Monto").fill("37.5");
  const detenido = (r: Route) => r.fulfill({ status: 502, contentType: "text/html", body: "" });
  await page.route("**/api/**", detenido);
  const pantalla = page.getByRole("dialog", { name: "Página en mantenimiento" });
  await expect(pantalla).toBeVisible({ timeout: 20_000 });
  await expect(pantalla).not.toContainText("revise su conexión");
  await expect(page.getByText(/Reconectando|502|servidor/)).toHaveCount(0);
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await sinDesborde(page, "mantenimiento");
  await page.emulateMedia({ colorScheme: "dark" });
  await pantalla.getByRole("button", { name: "Intentar ahora" }).click();
  await expect(pantalla.getByRole("button", { name: "Intentar ahora" })).toBeEnabled();
  await expect(pantalla).toBeVisible();
  await page.route("**/api/transacciones", (r) => r.fulfill({ json: [tx(1, 0, 2000, "Sueldo"), tx(2, 1, 10, "Desde otro equipo")] }));
  await page.unroute("**/api/**", detenido);
  await expect(pantalla).toBeHidden({ timeout: 15_000 });
  await expect(page.getByLabel("Monto")).toHaveValue("37.5"); // lo que escribia sigue ahi
  await page.getByRole("button", { name: "Cancelar" }).click();
  await expect(page.getByText("Desde otro equipo")).toBeVisible();
});

test("mantenimiento tambien antes de ingresar; un error de la propia API no lo muestra", async ({ page }) => {
  await page.route("**/api/**", (r) => r.abort());
  await page.goto("/login");
  const pantalla = page.getByRole("dialog", { name: "Página en mantenimiento" });
  await expect(pantalla).toContainText("revise su conexión");
  await page.route("**/api/**", (r) => r.fulfill({ status: 503, json: { statusCode: 503, message: "No disponible" } }));
  await expect(pantalla).toBeHidden({ timeout: 15_000 });
  await page.getByLabel("Correo").fill("demo@ejemplo.test");
  await page.getByLabel("Contraseña", { exact: true }).fill("clave");
  await page.getByRole("button", { name: "Ingresar" }).first().click();
  await expect(page.getByRole("alert")).toContainText("No disponible");
  await expect(pantalla).toBeHidden();
});

test("sin internet avisa al instante", async ({ page, context }) => {
  await preparar(page);
  await page.goto("/transacciones");
  await expect(page.getByText("Mercado")).toBeVisible();
  await context.setOffline(true);
  await expect(page.getByText("Sin internet. Reconectando…")).toBeVisible();
  await context.setOffline(false);
  await expect(page.getByText("Conexión recuperada")).toBeVisible();
});

test("lo que se escribia y la ultima pantalla se recuperan al volver", async ({ page, context }) => {
  await preparar(page);
  await page.goto("/transacciones");
  await page.getByRole("button", { name: "Nueva transacción" }).click();
  await page.getByLabel("Monto").fill("37.5");
  await page.getByLabel("Descripción (opcional)").fill("Taxi al trabajo");
  await page.close(); // se cerro la ventana sin guardar

  const otra = await context.newPage();
  await preparar(otra);
  await otra.goto("/");
  await expect(otra).toHaveURL(/\/transacciones$/);
  await expect(otra.getByLabel("Descripción (opcional)")).toHaveValue("Taxi al trabajo");
  await expect(otra.getByLabel("Monto")).toHaveValue("37.5");
  await expect(otra.getByText("Recuperamos lo que estaba escribiendo")).toBeVisible();
  await otra.screenshot({ path: "test-results/borrador.png" });
  await otra.getByRole("button", { name: "Cancelar" }).click();
  await otra.reload();
  await expect(otra.getByText("Mercado")).toBeVisible();
  await otra.waitForTimeout(400);
  await expect(otra.getByRole("dialog")).toHaveCount(0);

  await otra.goto("/tarjetas");
  await otra.getByRole("button", { name: "Agregar tarjeta" }).click();
  await otra.getByLabel("Banco").fill("Banco de ejemplo");
  await otra.reload();
  await expect(otra.getByLabel("Banco", { exact: true })).toHaveValue("Banco de ejemplo");
  // Dentro de la misma ventana, Inicio sigue siendo Inicio
  await otra.goto("/");
  await expect(otra.getByRole("heading", { name: "Resumen financiero" })).toBeVisible();
  await expect(otra).toHaveURL(/:\d+\/$/);
});

test("reportes: totales del periodo y descarga en Excel y PDF", async ({ page }) => {
  const errores: string[] = [];
  page.on("pageerror", (e) => errores.push(e.message));
  await preparar(page);
  await page.goto("/reportes");
  await expect(page.getByText("3 movimientos en el periodo")).toBeVisible();
  for (const total of ["S/ 2,000.00", "S/ 400.00", "S/ 1,600.00"]) await expect(page.locator("dd", { hasText: total }).first()).toBeVisible();
  await expect(page.getByRole("button", { name: /BCP •• 1111/ })).toBeVisible();
  await page.waitForTimeout(700);
  await sinDesborde(page, "reportes");
  // tocar un medio de pago filtra las categorias, el grafico y la lista
  await page.getByRole("button", { name: /BCP •• 1111/ }).click();
  await expect(page.getByRole("button", { name: /^Alimentacion/ })).toContainText("S/ 350.50");
  await expect(page.getByText("Mercado")).toBeVisible();
  await expect(page.getByText("Panadería")).toBeHidden();
  await page.getByRole("button", { name: "Quitar BCP •• 1111" }).click();
  await expect(page.getByText("Panadería")).toBeVisible();
  for (const [boton, ext, firma] of [["Excel", "xlsx", "PK"], ["PDF", "pdf", "%PDF"]]) {
    const espera = page.waitForEvent("download");
    await page.getByRole("button", { name: boton }).click();
    const d = await espera;
    if (ext === "xlsx") {
      // la alerta no tapa los botones ni, en movil, el menu inferior
      const alerta = page.locator("[data-sonner-toast]").first();
      await expect(alerta).toBeVisible();
      for (const [ancho, alto] of [[375, 812], [1280, 800]]) {
        await page.setViewportSize({ width: ancho, height: alto });
        await page.waitForTimeout(600);
        const c = (await alerta.boundingBox())!;
        await page.screenshot({ path: `test-results/alerta-${ancho}.png` });
        expect(c.y).toBeGreaterThan(alto / 2);
        if (ancho === 375) expect(c.y + c.height).toBeLessThanOrEqual((await page.getByRole("navigation", { name: "Navegacion principal" }).boundingBox())!.y - 8);
        else expect(c.x).toBeGreaterThan(ancho / 2);
      }
    }
    expect(d.suggestedFilename()).toMatch(new RegExp(`^finanzas_\\d{4}-\\d\\d-01_a_\\d{4}-\\d\\d-\\d\\d\\.${ext}$`));
    await d.saveAs(`test-results/reporte.${ext}`);
    expect(readFileSync(`test-results/reporte.${ext}`).subarray(0, firma.length).toString()).toBe(firma);
  }
  const esteAnio = String(new Date().getFullYear());
  const nombreMes = new Date().toLocaleDateString("es-PE", { month: "long" });
  await expect(page.getByRole("button", { name: new RegExp(`^Mes: ${nombreMes} de ${esteAnio}$`, "i") })).toBeVisible(); // abre en el mes actual
  await elegirMes(page, "2025", "Febrero");
  await expect(page.getByText("0 movimientos en el periodo")).toBeVisible();
  await elegirMes(page, esteAnio);
  await expect(page.getByText("3 movimientos en el periodo")).toBeVisible();
  await sinDesborde(page, "reportes-filtro");
  await page.getByRole("button", { name: "Fechas" }).click();
  await expect(page.getByLabel("Desde")).toHaveValue(`${new Date().getFullYear()}-01-01`);
  await expect(page.getByLabel("Hasta")).toHaveValue(`${new Date().getFullYear()}-12-31`);
  await expect(page.getByRole("button", { name: /^Mes: / })).toBeHidden();
  await page.getByLabel("Desde").fill("2020-01-01");
  await page.getByLabel("Hasta").fill("2020-01-31");
  await expect(page.getByText("No hay movimientos en estas fechas")).toBeVisible();
  await expect(page.getByRole("button", { name: "PDF" })).toBeDisabled();
  expect(errores).toEqual([]);
});

test("reportes: el aviso de gastos sin clasificar lleva justo a esos gastos", async ({ page }) => {
  const otros = { Id: 3, Nombre: "Otros gastos", Tipo: "G", Icono: null, Color: "#6b7280" };
  await preparar(page, {
    categorias: [...categorias, otros],
    transacciones: [tx(1, 0, 2000, "Sueldo"), tx(2, 1, 50, "Mercado"), { ...tx(3, 1, 300, "Compra rara"), CategoriaId: 3, categoria: otros }, { ...tx(4, 1, 90.8, "PAGO BANCA MOVIL"), CategoriaId: 3, categoria: otros }],
  });
  await page.goto("/reportes");
  await expect(page.getByText("S/ 90.80 en pagos de tarjeta")).toBeVisible();
  await sinDesborde(page, "reportes-avisos");
  await expect(page.getByText("S/ 300.00 sin clasificar")).toBeVisible();
  await page.getByRole("link", { name: "Clasificar gastos" }).click();
  await expect(page).toHaveURL(/\/transacciones$/);
  await expect(page.getByText("Compra rara").first()).toBeVisible();
  await expect(page.getByText("Mercado")).toBeHidden();
  await page.getByRole("button", { name: "Quitar Otros gastos" }).click();
  await expect(page.getByText("Mercado").first()).toBeVisible();
});

test("control de accesos: acepta, crea, edita, elimina, ve ingresos y cierra una sesion", async ({ page }) => {
  await preparar(page, {
    "auth/perfil": { ...perfil, admin: true },
    administracion: {
      sesionActual: 10,
      usuarios: [persona(3, "Persona Nueva", "P"), persona(2, "Persona con un nombre bastante largo de verdad", "A", { Sesiones: 1, Bloqueados: ["boletas"], UltimoIngreso: new Date().toISOString() }), persona(1, "Usuario Demo", "A", { Rol: "A" })],
      accesos: [ingreso(10, 1, { Ip: "192.0.2.10:38703" }), ingreso(9, 2, { Latitud: -12.0464, Longitud: -77.0428, PrecisionM: 25 }), ingreso(8, 2, { SinUbicacion: "NO_ACEPTO", Metodo: "G", CerradaEn: new Date().toISOString() }), ingreso(7, 2, { Resultado: "CLAVE" })],
    },
  });
  const fallo = (Id: number, Mensaje: string, Lugar: string, Codigo: number | null = 400) => ({ Id, Fecha: new Date().toISOString(), Codigo, Lugar, Mensaje, Navegador: null });
  await page.route("**/api/administracion/personas/*", (r) => r.fulfill({ json: configuracion() }));
  await page.route("**/api/errores/*", (r) => r.fulfill({ json: r.request().url().endsWith("/2")
    ? { Disponible: true, Errores: [fallo(9, "El archivo no es un PDF válido", "/tarjetas", null), fallo(8, "La fecha no es válida", "POST /api/transacciones/importar"), ...[7, 6, 5, 4].map((n) => fallo(n, `Otro error ${n}`, "GET /api/boletas"))] }
    : { Disponible: false, Errores: [] } }));
  const cambios: [string, string, unknown][] = [];
  page.on("request", (r) => { if (!["GET", "OPTIONS"].includes(r.method()) && r.url().includes("/administracion")) cambios.push([r.method(), new URL(r.url()).pathname, r.postDataJSON()]); });
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");
  await page.getByRole("link", { name: "Control de Accesos: 1 por revisar" }).click();
  await expect(page.getByText("Persona Nueva", { exact: true })).toBeVisible();
  await sinDesborde(page, "accesos-solicitudes");
  await page.getByRole("button", { name: "Aceptar" }).click();
  await expect.poll(() => cambios).toEqual([["PATCH", "/api/administracion/usuarios/3", { Estado: "A" }]]);

  await page.getByRole("button", { name: "Personas" }).click();
  await expect(page.getByRole("region", { name: "Módulos" }).getByRole("listitem").filter({ hasText: "Mis boletas" })).toContainText("Sin acceso");
  const errores = page.getByRole("region", { name: "Errores" });
  await expect(errores.getByRole("listitem")).toHaveCount(5);
  await expect(errores.getByRole("listitem").nth(0)).toContainText(/no es un PDF válido.*En la pantalla Wallet/);
  await expect(errores.getByRole("listitem").nth(1)).toContainText(/Al guardar en Transacciones.*código 400/);
  await errores.getByRole("button", { name: "Ver los 6" }).click();
  await expect(errores.getByRole("listitem")).toHaveCount(6);
  await sinDesborde(page, "accesos-personas");
  await page.getByRole("button", { name: "Editar" }).click();
  const dialogo = page.getByRole("dialog");
  await expect(dialogo.getByLabel("Mis boletas")).not.toBeChecked();
  await dialogo.getByLabel("Nombre").fill("Persona Dos");
  await dialogo.getByLabel("Mis boletas").check();
  await dialogo.getByLabel("Reportes").uncheck();
  await page.waitForTimeout(200);
  await page.screenshot({ path: "test-results/accesos-permisos.png" });
  await dialogo.getByRole("button", { name: "Guardar" }).click();
  await expect.poll(() => cambios.at(-1)).toEqual(["PATCH", "/api/administracion/usuarios/2", { Nombre: "Persona Dos", Email: "persona2@ejemplo.test", Rol: "U", Bloqueados: ["reportes"] }]);
  await expect(dialogo).toBeHidden();
  await page.getByRole("button", { name: "Eliminar" }).click();
  await page.getByRole("alertdialog").or(dialogo).getByRole("button", { name: "Eliminar" }).click();
  await expect.poll(() => cambios.at(-1)?.slice(0, 2)).toEqual(["DELETE", "/api/administracion/usuarios/2"]);
  // lo propio: solo nombre y correo, sin bloquearse ni eliminarse
  await page.getByRole("button", { name: /Usuario Demo \(usted\)/ }).click();
  await expect(errores).toContainText("Aún no se registran"); // falta el script 023
  await expect(page.getByText("IP 192.0.2.10", { exact: false }).first()).not.toContainText("38703");
  await expect(page.getByRole("button", { name: "Bloquear" })).toBeHidden();
  await expect(page.getByRole("button", { name: "Eliminar" })).toBeHidden();
  await page.getByRole("button", { name: "Editar" }).click();
  await expect(dialogo.getByLabel("Correo")).toHaveValue("persona1@ejemplo.test");
  await expect(dialogo.getByRole("checkbox")).toHaveCount(0);
  await dialogo.getByRole("button", { name: "Cancelar" }).click();
  await page.getByRole("button", { name: "Nueva persona" }).click();
  await dialogo.getByLabel("Nombre").fill("Rosa");
  await dialogo.getByLabel("Correo").fill("rosa@ejemplo.test");
  await dialogo.getByLabel("Contraseña").fill("clave-de-prueba");
  await page.waitForTimeout(250);
  await page.screenshot({ path: "test-results/accesos-nueva.png" });
  await dialogo.getByRole("button", { name: "Crear persona" }).click();
  await expect.poll(() => cambios.at(-1)).toEqual(["POST", "/api/administracion/usuarios", { Nombre: "Rosa", Email: "rosa@ejemplo.test", Password: "clave-de-prueba", Rol: "U", Bloqueados: [] }]);

  await page.getByRole("button", { name: "Ingresos" }).click();
  await expect(page.getByRole("link", { name: /Ver en el mapa/ })).toHaveAttribute("href", "https://www.google.com/maps?q=-12.0464,-77.0428");
  await expect(page.getByText("Sin ubicación: no quiso compartirla")).toBeVisible();
  const historial = page.getByRole("region", { name: "Historial" });
  await expect(historial.getByRole("listitem")).toHaveCount(2);
  await expect(page.getByText("Este equipo")).toBeVisible();
  await sinDesborde(page, "accesos-ingresos");
  await page.getByRole("button", { name: "Cerrar sesión" }).click();
  await expect.poll(() => cambios.at(-1)?.slice(0, 2)).toEqual(["POST", "/api/administracion/sesiones/9/cerrar"]);
  await historial.getByLabel("Resultado").selectOption("Contraseña incorrecta");
  await expect(historial.getByRole("listitem")).toHaveCount(1);
  await historial.getByRole("button", { name: /Eliminar registro/ }).click();
  await page.getByRole("alertdialog").or(dialogo).getByRole("button", { name: "Eliminar" }).click();
  await expect.poll(() => cambios.at(-1)?.slice(0, 2)).toEqual(["DELETE", "/api/administracion/ingresos/7"]);
});

test("quien no es administrador no ve accesos ni los modulos que le quitaron", async ({ page }) => {
  await preparar(page, { "auth/perfil": { ...perfil, bloqueados: ["tarjetas"] } });
  const pedidos: string[] = [];
  page.on("request", (r) => pedidos.push(r.url()));
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/accesos");
  await expect(page.getByText("No tiene acceso a esta sección")).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Módulos" }).getByRole("link")).toHaveText(["Inicio", "Transacciones", "Metas de Ahorro", "Mis Boletas", "Reportes"]);
  await page.goto("/tarjetas");
  await expect(page.getByText("No tiene acceso a esta sección")).toBeVisible();
  expect(pedidos.filter((u) => u.includes("/administracion"))).toEqual([]);
});

test("ubicacion: explica, la pide una vez y registra el punto o el motivo", async ({ page, context }) => {
  await context.grantPermissions(["geolocation"]);
  await context.setGeolocation({ latitude: -12.05, longitude: -77.04, accuracy: 30 });
  await page.addInitScript(() => { navigator.permissions.query = async () => ({ state: "prompt" }) as PermissionStatus; });
  const falta = { ...perfil, pedirUbicacion: true };
  await preparar(page, { "auth/perfil": falta });
  const enviados: unknown[] = [];
  await page.route("**/api/auth/ubicacion", (r) => { enviados.push(r.request().postDataJSON()); falta.pedirUbicacion = false; return r.fulfill({ json: {} }); });
  await page.goto("/transacciones");
  const aviso = page.getByRole("dialog", { name: "¿Desde dónde ingresa?" });
  await expect(aviso).toBeVisible();
  await page.waitForTimeout(250);
  await page.screenshot({ path: "test-results/ubicacion.png" });
  await aviso.getByRole("button", { name: "Compartir" }).click();
  await expect.poll(() => enviados).toEqual([{ Latitud: -12.05, Longitud: -77.04, PrecisionM: 30 }]);
  await expect(aviso).toBeHidden();
  falta.pedirUbicacion = true;
  await page.reload();
  await aviso.getByRole("button", { name: "Ahora no" }).click();
  await expect.poll(() => enviados[1]).toEqual({ Motivo: "NO_ACEPTO" });
  await expect(page.getByText("Mercado")).toBeVisible();
});

test("ubicacion: se puede omitir mientras el navegador espera respuesta", async ({ page }) => {
  await page.addInitScript(() => {
    navigator.permissions.query = async () => ({ state: "prompt" }) as PermissionStatus;
    navigator.geolocation.getCurrentPosition = (ok) => { (window as unknown as { responder: () => void }).responder = () => ok({ coords: { latitude: 1, longitude: 2, accuracy: 3 } } as GeolocationPosition); };
  });
  const falta = { ...perfil, pedirUbicacion: true };
  await preparar(page, { "auth/perfil": falta });
  const enviados: unknown[] = [];
  await page.route("**/api/auth/ubicacion", (r) => { enviados.push(r.request().postDataJSON()); falta.pedirUbicacion = false; return r.fulfill({ json: {} }); });
  await page.goto("/transacciones");
  const aviso = page.getByRole("dialog", { name: "¿Desde dónde ingresa?" });
  await aviso.getByRole("button", { name: "Compartir" }).click();
  await expect(aviso.getByRole("button", { name: "Buscando…" })).toBeDisabled();
  await aviso.getByRole("button", { name: "Ahora no" }).click();
  await expect(aviso).toBeHidden();
  await page.evaluate(() => (window as unknown as { responder: () => void }).responder()); // respuesta tardia: se ignora
  await page.waitForTimeout(300);
  expect(enviados).toEqual([{ Motivo: "NO_ACEPTO" }]);
});

test("Google: usa su boton oficial; sin configurar, lo explica", async ({ page }) => {
  let google: string | null = null;
  await page.route("**/api/**", (r) => {
    const ruta = new URL(r.request().url()).pathname;
    if (ruta === "/api/auth/config") return r.fulfill({ json: { google } });
    if (ruta === "/api/auth/google") return r.fulfill({ status: 403, json: { message: "Solicitud enviada. Podrá ingresar cuando el administrador la acepte." } });
    return r.fulfill({ json: {} });
  });
  await page.route("https://accounts.google.com/**", (r) => r.fulfill({ contentType: "text/javascript", body: `
    let cb; window.google = { accounts: { id: { initialize: (c) => { cb = c.callback; }, renderButton: (n) => { const b = document.createElement("button"); b.textContent = "Google oficial"; b.onclick = () => cb({ credential: "token-de-google-de-prueba" }); n.append(b); } } } };` }));
  await page.goto("/login");
  await page.getByRole("button", { name: "Continuar con Google" }).click();
  await expect(page.getByRole("alert")).toContainText("no está disponible");
  google = "mi-app";
  await page.reload();
  const envio = page.waitForRequest("**/api/auth/google");
  await page.getByRole("button", { name: "Google oficial" }).click();
  expect((await envio).postDataJSON()).toEqual({ Token: "token-de-google-de-prueba", Equipo: expect.stringMatching(/^[0-9a-f]{32}$/) });
  await expect(page.getByRole("status").filter({ hasText: "Solicitud enviada" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Registrarse" })).toBeVisible();
});

test("soporte: entra sin pedir permiso y registra en esa cuenta, no guarda nada en el equipo y vuelve al administrador", async ({ page }) => {
  test.slow();
  const otra = persona(2, "Ana María Torres", "A", { Sesiones: 1 });
  await preparar(page, { "auth/perfil": { ...perfil, admin: true }, administracion: { sesionActual: 10, usuarios: [otra, persona(1, "Usuario Demo", "A", { Rol: "A" })], accesos: [ingreso(10, 1)] } });
  const enviados: [string, string, string | undefined, unknown][] = [];
  page.on("request", (r) => { if (!["GET", "OPTIONS"].includes(r.method())) enviados.push([r.method(), new URL(r.url()).pathname, r.headers().authorization, r.postDataJSON()]); });
  let conf = configuracion({ Soporte: { Disponible: false, Registro: [] } });
  await page.route("**/api/administracion/personas/2", (r) => r.fulfill({ json: conf }));
  await page.route("**/api/errores/*", (r) => r.fulfill({ json: { Disponible: true, Errores: [] } }));
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/accesos");
  const entrada = page.getByRole("region", { name: "Entrar a su cuenta" });
  await expect(entrada).toContainText("Aún no disponible");
  await expect(entrada.getByRole("button", { name: "Entrar a su cuenta" })).toBeDisabled();
  const datos = page.getByRole("region", { name: "Configuración" });
  await expect(datos).toContainText(/BCP.*falta su día de corte.*1111/s);
  await expect(datos).not.toContainText("S/");
  await datos.getByRole("button", { name: "Apagar Telegram" }).click();
  await page.getByRole("button", { name: "Sí, apagar" }).click();
  await expect.poll(() => enviados.at(-1)?.slice(0, 2)).toEqual(["POST", "/api/administracion/personas/2/restablecer"]);
  await page.waitForTimeout(400);

  conf = configuracion({ Soporte: { Disponible: true, Registro: [] } });
  await page.reload();
  await sinDesborde(page, "accesos-configuracion");
  await page.route("**/api/administracion/personas/2/entrar", (r) => r.fulfill({ status: 201, json: { accessToken: "token-soporte", user: { id: 2, nombre: "Ana María Torres", email: "ana@ejemplo.test" } } }));
  const normal = async (r: Route) => (r.request().headers().authorization === "Bearer token-soporte" ? r.fulfill({ json: { ...perfil, id: 2, nombre: "Ana María Torres" } }) : r.fallback());
  await page.route("**/api/auth/perfil", normal);
  await page.route("**/api/estados-tarjeta", (r) => r.fulfill({ json: { Disponible: true, Tarjetas: { 1: { cierres: [{ hasta: "2026-12-27", total: 4321.09 }], pagos: [] } } } }));
  await page.route("**/api/plan-mensual", (r) => (r.request().headers().authorization === "Bearer token-soporte" ? r.fulfill({ json: { Ingreso: null, Gasto: null } }) : r.fallback())); // no debe pedirle su plan
  const antes = await page.evaluate(() => JSON.stringify({ ...localStorage, cf_actividad: "" }));
  await entrada.getByRole("button", { name: "Entrar a su cuenta" }).click();
  const aviso = page.getByRole("status", { name: "Modo soporte" });
  await expect(aviso).toContainText(/Está en la cuenta.*de Ana María Torres.*Puede registrar, editar y eliminar/);
  await expect(page.getByRole("link", { name: /Control de Accesos/ })).toHaveCount(0);
  enviados.length = 0;
  await sinDesborde(page, "soporte");
  for (const ruta of ["/tarjetas", "/transacciones", "/ahorros", "/boletas", "/reportes", "/notificaciones", "/perfil", "/perfil?ver=conexiones"]) {
    await page.goto(ruta);
    await expect(aviso).toBeVisible();
    await page.waitForTimeout(250);
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page.locator("[data-sonner-toast]")).toHaveCount(0);
  }
  await page.goto("/transacciones");
  await page.getByRole("button", { name: "Nueva transacción" }).click();
  await page.keyboard.press("Escape");
  expect(enviados).toEqual([]); // mirar no envia nada
  // Lo que registra va a la cuenta de ella; su clave no se toca
  const libre = await page.evaluate(async () => {
    const { apiRequest } = await import("/src/lib/api.ts" as string);
    const { useAuth } = await import("/src/lib/auth.ts" as string);
    const { token } = useAuth.getState();
    const pedir = (path: string, body: object) => apiRequest(path, { method: "POST", token, body }).then(() => "si", (e: Error) => e.message);
    return [await pedir("/transacciones", { Monto: 10 }), await pedir("/auth/clave", {})];
  });
  expect(libre[0]).toBe("si");
  expect(libre[1]).toContain("no puede cambiar su contraseña");
  expect(enviados.map((e) => e.slice(0, 3))).toEqual([["POST", "/api/transacciones", "Bearer token-soporte"]]);
  enviados.length = 0;
  expect(await page.evaluate(() => JSON.stringify({ ...localStorage, cf_actividad: "" }))).toBe(antes); // ni queda en el equipo
  await page.reload();
  await expect(aviso).toBeVisible();
  await aviso.getByRole("button", { name: "Volver al administrador" }).click();
  await expect(page).toHaveURL(/\/accesos$/);
  await expect(page.getByRole("heading", { name: "Control de accesos" })).toBeVisible();
  await expect(aviso).toHaveCount(0);
  expect(enviados.map((e) => e.slice(0, 3))).toEqual([["POST", "/api/soporte/salir", "Bearer token-soporte"]]);
  expect(await page.evaluate(() => JSON.stringify(sessionStorage))).not.toMatch(/token-soporte|4321/);

  // Si se cierra su sesion, vuelve solo
  await entrada.getByRole("button", { name: "Entrar a su cuenta" }).click();
  await expect(aviso).toBeVisible();
  await page.route("**/api/transacciones", (r) => (r.request().headers().authorization === "Bearer token-soporte" ? r.fulfill({ status: 401, json: { message: "x" } }) : r.fallback()));
  await page.goto("/transacciones");
  await expect(page).toHaveURL(/\/accesos$/);
  expect(await page.evaluate(() => localStorage.getItem("cf_token"))).toBe("prueba");
});

test("mi perfil: se ve quien entro y que cambio, sin alertar", async ({ page }) => {
  await preparar(page, { "auth/sesiones": [], soporte: { Disponible: true, Registro: [{ Id: 3, Por: "Jefe Demo", Accion: "BOLETAS", Veces: 2, Fecha: new Date().toISOString(), Vence: null, CerradaEn: null }, { Id: 2, Por: "Jefe Demo", Accion: "ENTRO", Fecha: new Date().toISOString(), Vence: null, CerradaEn: null }] } });
  await page.goto("/notificaciones");
  await expect(page.getByRole("heading", { name: "Notificaciones" }).first()).toBeVisible();
  await page.waitForTimeout(400);
  await expect(page.getByText(/administrador|Jefe Demo/)).toHaveCount(0);
  await page.goto("/perfil");
  const ayuda = page.getByRole("region", { name: "Ayuda del administrador" });
  await expect(ayuda).toContainText("Jefe Demo entró a la cuenta");
  await expect(ayuda).toContainText("Jefe Demo registró o cambió boletas (2 veces)");
  await expect(ayuda.getByRole("button")).toHaveCount(0);
  await sinDesborde(page, "entradas-soporte");
});

test("archivos: que tan bien se leen, que fallo y una plantilla nueva probada con una boleta", async ({ page }) => {
  const lectura = (Id: number, extra = {}) => ({ Id, UsuarioId: 2, Fecha: new Date().toISOString(), Tipo: "ESTADO", Formato: "PDF", Banco: "BCP", PlantillaId: null, Motivo: null, Leidos: 40, ...extra });
  await preparar(page, {
    "auth/perfil": { ...perfil, admin: true },
    administracion: { sesionActual: 1, usuarios: [persona(2, "Persona con un nombre bastante largo de verdad", "A"), persona(1, "Usuario Demo", "A", { Rol: "A" })], accesos: [] },
    importaciones: { Disponible: true, Importaciones: [lectura(1), lectura(2), lectura(3, { Motivo: "TOTAL" }), lectura(4, { Banco: null, Motivo: "FORMATO", Leidos: 0, Formato: "EXCEL" }), lectura(5, { Tipo: "BOLETA", Banco: null, PlantillaId: 1, Leidos: 6 })] },
    "importaciones/plantillas": [{ Id: 1, Empresa: "Empresa Demo", Detecta: "EMPRESA DEMO", Conceptos: [] }],
  });
  await page.route("**/api/administracion/personas/*", (r) => r.fulfill({ json: configuracion() }));
  await page.route("**/api/errores/*", (r) => r.fulfill({ json: { Disponible: true, Errores: [] } }));
  const guardadas: unknown[] = [];
  page.on("request", (r) => { if (r.method() === "POST" && r.url().includes("/importaciones")) guardadas.push([new URL(r.url()).pathname, r.postDataJSON()]); });
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/accesos");
  await page.getByRole("button", { name: "Archivos" }).click();
  const resumen = page.getByRole("region", { name: "Lectura de archivos" });
  await expect(resumen.getByRole("region", { name: "Estados de cuenta" })).toContainText("50 %");
  await expect(resumen.getByRole("listitem").filter({ hasText: "BCP" })).toContainText(/2 de 3.*120 movimientos reconocidos/);
  await expect(resumen.getByRole("region", { name: "Boletas" })).toContainText(/100 %.*Empresa Demo/);
  const ultimos = page.getByRole("region", { name: "Últimos archivos" });
  await expect(ultimos.getByRole("listitem")).toHaveCount(2);
  await expect(ultimos).toContainText(/La suma no coincide con el total del banco.*Banco sin reconocer · Excel/);
  await sinDesborde(page, "accesos-archivos");
  await page.getByRole("button", { name: "Nueva", exact: true }).click();
  const dialogo = page.getByRole("dialog");
  await dialogo.getByLabel("Elegir archivo PDF").setInputFiles(pdfDe(["OTRA EMPRESA S.A.C.", "BOLETA DE PAGO OCTUBRE 2026", "DESCUENTOS", "VALE 500.00", "TOTAL INGRESOS 2,000.00 TOTAL DESCUENTOS 500.00 NETO A PAGAR 1,500.00"]));
  await expect(dialogo.getByRole("status")).toContainText("sin reconocer la empresa");
  await dialogo.getByLabel("Empresa", { exact: true }).fill("Otra Empresa");
  await dialogo.getByLabel("Texto que siempre trae su boleta").fill("otra empresa s.a.c.");
  await dialogo.getByRole("button", { name: "Dar otro nombre a Vale" }).click();
  await dialogo.getByLabel("Qué significa 1").fill("Anticipo de sueldo");
  await dialogo.getByLabel("Es dinero que ya recibió antes").check();
  await expect(dialogo.getByRole("status")).toContainText("Suma lo mismo que la boleta · reconocida como Otra Empresa");
  await expect(dialogo).toContainText("Anticipo de sueldo · ya recibido");
  for (const [ancho, alto] of [[375, 812], [1280, 800]]) {
    await page.setViewportSize({ width: ancho, height: alto });
    await page.waitForTimeout(300);
    await page.screenshot({ path: `test-results/plantilla-${ancho}.png` });
  }
  await dialogo.getByRole("button", { name: "Guardar" }).click();
  await expect(dialogo).toBeHidden();
  expect(guardadas).toEqual([["/api/importaciones/plantillas", { Empresa: "Otra Empresa", Detecta: "otra empresa s.a.c.", Conceptos: [{ Busca: "Vale", Nombre: "Anticipo de sueldo", Adelanto: true }] }]]); // la prueba no se anota
});

test("sesion: cinco minutos sin uso la cierran, con la pagina abierta, cerrada o en el celular", async ({ page, context }) => {
  test.slow();
  await page.clock.install();
  await preparar(page);
  const llamadas: string[] = [];
  page.on("request", (r) => { if (r.method() !== "OPTIONS") llamadas.push(new URL(r.url()).pathname.replace("/api", "")); });
  const aviso = page.getByRole("alertdialog", { name: "¿Sigue ahí?" });
  const cerrada = page.getByText("Cerramos su sesión por 5 minutos sin uso");
  const sueldo = page.getByText("3 movimientos ·");
  await page.goto("/transacciones");
  await expect(sueldo).toBeVisible();

  // Usandola no se cierra, y el servidor se entera
  for (let i = 0; i < 3; i++) { await page.clock.runFor("03:00"); await page.mouse.move(200 + i * 20, 300); await page.mouse.wheel(0, 10); }
  await expect(aviso).toBeHidden();
  await expect.poll(() => llamadas.filter((l) => l === "/auth/actividad").length).toBeGreaterThanOrEqual(3);

  // Sin tocar nada avisa un minuto antes; el mouse solo no cuenta como respuesta
  await page.getByRole("button", { name: "Nueva transacción" }).click();
  await page.getByLabel("Monto").fill("37.5");
  await page.clock.runFor("04:10");
  await expect(aviso).toBeVisible();
  for (const [ancho, alto] of [[320, 640], [390, 844], [1280, 800]]) {
    await page.setViewportSize({ width: ancho, height: alto });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    await page.screenshot({ path: `test-results/inactividad-${ancho}.png` });
  }
  await aviso.getByRole("button", { name: "Seguir conectado" }).click();
  await expect(aviso).toBeHidden();
  await expect(page.getByLabel("Monto")).toHaveValue("37.5");

  await page.clock.runFor("05:05");
  await expect(page).toHaveURL(/\/login$/);
  await expect(cerrada).toBeVisible();
  await page.screenshot({ path: "test-results/inactividad-login.png" });
  expect(llamadas).toContain("/auth/salir");
  expect(await page.evaluate(() => [localStorage.getItem("cf_token"), localStorage.getItem("cf_user")])).toEqual([null, null]);

  // Vuelve a ingresar: sigue en la misma pantalla y con lo que escribia
  await page.route("**/api/auth/login", (r) => r.fulfill({ json: { accessToken: "prueba", user: { id: 1, nombre: "Usuario Demo", email: "demo@ejemplo.test" } } }));
  await page.getByLabel("Correo").fill("demo@ejemplo.test");
  await page.getByLabel("Contraseña", { exact: true }).fill("no-es-real");
  await page.getByRole("button", { name: "Ingresar", exact: true }).click();
  await expect(page).toHaveURL(/\/transacciones$/);
  await expect(page.getByLabel("Monto")).toHaveValue("37.5");

  // Cierra la pagina y vuelve antes: sigue. Vuelve despues: pide ingresar sin mostrar nada
  const reabrir = async (hace: number) => {
    const otra = await context.newPage();
    await preparar(otra);
    await otra.addInitScript((ms) => localStorage.setItem("cf_actividad", String(Date.now() - ms)), hace);
    const pedidos: string[] = [];
    otra.on("request", (r) => pedidos.push(new URL(r.url()).pathname));
    await otra.goto("/transacciones");
    return { otra, pedidos };
  };
  await page.close();
  const pronto = await reabrir(3 * 60_000);
  await expect(pronto.otra.getByText("3 movimientos ·")).toBeVisible();
  await pronto.otra.close();
  const tarde = await reabrir(6 * 60_000);
  await expect(tarde.otra).toHaveURL(/\/login$/);
  await expect(tarde.otra.getByText("Cerramos su sesión por 5 minutos sin uso")).toBeVisible();
  expect(tarde.pedidos).not.toContain("/api/transacciones");
});

test("sesion: en el celular, al volver a la app vencida el primer toque no la revive", async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await ctx.newPage();
  await page.clock.install();
  await preparar(page);
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Resumen financiero" })).toBeVisible();
  // El telefono duerme la pagina: ningun reloj corre, solo cambia la hora
  await page.clock.pauseAt(Date.now() + 1000);
  await page.clock.setFixedTime(Date.now() + 6 * 60_000);
  await page.touchscreen.tap(200, 400);
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByText("Cerramos su sesión por 5 minutos sin uso")).toBeVisible();
  await ctx.close();
});

test("sesion: dentro de otra cuenta tambien se cierra, junto con la del administrador", async ({ page }) => {
  await page.clock.install();
  await preparar(page);
  await page.addInitScript(() => { if (!localStorage.getItem("cf_inactivo")) sessionStorage.setItem("cf_soporte", JSON.stringify({ token: "token-soporte", user: { id: 2, nombre: "Ana María Torres", email: "ana@ejemplo.test" } })); });
  const salidas: string[] = [];
  page.on("request", (r) => { if (r.method() === "POST" && r.url().endsWith("/salir")) salidas.push(`${new URL(r.url()).pathname} ${r.headers().authorization}`); });
  await page.goto("/");
  await expect(page.getByRole("status", { name: "Modo soporte" })).toBeVisible();
  await page.clock.runFor("05:05");
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByText("Cerramos su sesión por 5 minutos sin uso")).toBeVisible();
  expect(salidas.sort()).toEqual(["/api/auth/salir Bearer prueba", "/api/soporte/salir Bearer token-soporte"]);
  expect(await page.evaluate(() => sessionStorage.getItem("cf_soporte"))).toBeNull();
});

/** Reproductor de mentira con el mismo protocolo de YouTube: 10 segundos de video */
const REPRODUCTOR = `<body style="margin:0;background:#222;color:#fff"><button onclick="ver()">Reproducir</button><button onclick="saltar()">Saltar al final</button><script>
let t = 0; const decir = () => parent.postMessage(JSON.stringify({ event: "infoDelivery", info: { currentTime: t, duration: 10 } }), "*");
addEventListener("message", decir);
function ver() { const r = setInterval(() => { t += 0.5; decir(); if (t >= 10) clearInterval(r); }, 20); }
function saltar() { t = 9.9; decir(); }
</script>`;
const videoDe = (Id: number, Titulo: string, Visto: boolean, extra = {}) => ({ Id, Youtube: "abcDEF12_-3", Titulo, Fecha: new Date().toISOString(), Visto, ...extra });

test("video de ayuda: llega como notificacion, hay que verlo completo y queda en Preferencias", async ({ page }) => {
  let visto = false;
  await preparar(page);
  await page.route("**/api/videos", (r) => r.fulfill({ json: { Disponible: true, Videos: [videoDe(4, "Cómo registrar sus gastos", visto)] } }));
  await page.route("**/api/videos/4/visto", (r) => { visto = true; return r.fulfill({ json: {} }); });
  await page.route("https://www.youtube-nocookie.com/**", (r) => r.fulfill({ contentType: "text/html", body: REPRODUCTOR }));
  await page.goto("/");
  const ventana = page.getByRole("dialog", { name: "Cómo registrar sus gastos" });
  const continuar = ventana.getByRole("button", { name: "Continuar" });
  await expect(ventana).toContainText("Véalo completo para continuar");
  await page.keyboard.press("Escape");
  await expect(continuar).toBeDisabled();
  await sinDesborde(page, "video");
  const marco = ventana.frameLocator("iframe");
  await marco.getByText("Saltar al final").click();
  await page.waitForTimeout(300);
  await expect(continuar).toBeDisabled(); // adelantar no cuenta
  await page.reload();
  await marco.getByText("Reproducir").click();
  await expect(continuar).toBeEnabled();
  await continuar.click();
  await expect(ventana).toBeHidden();
  await page.getByRole("button", { name: /Notificaciones: \d+ sin leer/ }).first().click();
  await page.getByRole("link", { name: /Nuevo video de ayuda.*Cómo registrar sus gastos/s }).click();
  await expect(page).toHaveURL(/ver=preferencias/);
  await page.getByRole("button", { name: "Ver video: Cómo registrar sus gastos" }).click();
  await expect(ventana.frameLocator("iframe").getByText("Reproducir")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(ventana).toBeHidden();
});

test("video de ayuda: si YouTube no carga, nadie queda fuera de su cuenta", async ({ page }) => {
  await page.clock.install();
  await preparar(page, { videos: { Disponible: true, Videos: [videoDe(4, "Cómo registrar sus gastos", false)] } });
  await page.route("https://www.youtube-nocookie.com/**", (r) => r.abort());
  await page.goto("/");
  const ventana = page.getByRole("dialog", { name: "Cómo registrar sus gastos" });
  await expect(ventana.getByRole("button", { name: "Continuar" })).toBeDisabled();
  await page.clock.runFor(13_000);
  await expect(ventana).toContainText("no se pudo mostrar aquí");
  await expect(ventana.getByRole("link", { name: "Abrir en YouTube" })).toHaveAttribute("href", "https://www.youtube.com/watch?v=abcDEF12_-3");
  await expect(ventana.getByRole("button", { name: "Continuar" })).toBeEnabled();
  await page.screenshot({ path: "test-results/video-fallo.png" });
});

test("video de ayuda: el administrador lo publica y ve quien falta", async ({ page }) => {
  let lista: object[] = [];
  let enviado: unknown;
  await preparar(page, { "auth/perfil": { ...perfil, admin: true }, administracion: { sesionActual: 10, usuarios: [persona(2, "Ana María Torres", "A"), persona(1, "Usuario Demo", "A", { Rol: "A" })], accesos: [ingreso(10, 1)] } });
  await page.route("**/api/videos", (r) => {
    if (r.request().method() !== "POST") return r.fulfill({ json: { Disponible: true, Videos: lista } });
    enviado = r.request().postDataJSON();
    lista = [videoDe(4, "Cómo registrar sus gastos", true, { VistoPor: [1] })];
    return r.fulfill({ status: 201, json: {} });
  });
  await page.route("**/api/administracion/personas/*", (r) => r.fulfill({ json: configuracion() }));
  await page.route("**/api/errores/*", (r) => r.fulfill({ json: { Disponible: true, Errores: [] } }));
  await page.goto("/accesos");
  await page.getByRole("button", { name: "Video de ayuda" }).click();
  const ventana = page.getByRole("dialog", { name: "Video de ayuda" });
  await ventana.getByLabel("Enlace de YouTube").fill("https://vimeo.com/1");
  await expect(ventana).toContainText("No es un enlace de un video de YouTube");
  await expect(ventana.getByRole("button", { name: "Publicar" })).toBeDisabled();
  await ventana.getByLabel("Enlace de YouTube").fill("https://youtu.be/abcDEF12_-3");
  await ventana.getByLabel("Título").fill("Cómo registrar sus gastos");
  await ventana.getByRole("button", { name: "Publicar" }).click();
  await expect(ventana.getByRole("list", { name: "Videos publicados" })).toContainText(/Cómo registrar sus gastos.*Falta: Ana/);
  expect(enviado).toEqual({ Titulo: "Cómo registrar sus gastos", Enlace: "https://youtu.be/abcDEF12_-3" });
  await sinDesborde(page, "video-publicar");
});

test("perfil: con Google no se ofrece cambiar la contrasena; el plan sale de la boleta y en otra cuenta no hay botones que fallen", async ({ page }) => {
  await preparar(page, {
    "auth/sesiones": [{ Id: 10, Fecha: new Date().toISOString(), Metodo: "G", Navegador: "", Actual: true }],
    "plan-mensual": { Sueldo: 2000, Descuentos: [{ Nombre: "AFP aporte", Monto: 200 }], IngresoMes: null, Boleta: null, Ingreso: 1800, Gasto: null, DeBoletas: 7 },
    telegram: { Disponible: true, Conectado: false }, "correo-avisos": { Disponible: true, Activo: false }, buzon: { Disponible: true, Movimientos: [], SinLeer: [] },
  });
  await page.goto("/perfil");
  await expect(page.getByRole("region", { name: "Seguridad" })).toContainText("su contraseña es la de Google");
  await expect(page.getByRole("button", { name: "Cambiar contraseña" })).toHaveCount(0);
  await expect(page.getByRole("dialog")).toHaveCount(0); // ya no le pide armar su plan
  await expect(page.getByText("Promedio de sus 7 boletas")).toBeVisible();
  await page.getByRole("button", { name: "Cambiar", exact: true }).click();
  await expect(page.getByLabel(/Sueldo mensual/)).toHaveValue("2000");
  await expect(page.getByLabel("Nombre del descuento 1")).toHaveValue("AFP aporte");
  await page.keyboard.press("Escape");
  await page.evaluate(() => sessionStorage.setItem("cf_soporte", JSON.stringify({ token: "token-soporte", user: { id: 2, nombre: "Ana María Torres", email: "ana@ejemplo.test" } })));
  await page.goto("/perfil?ver=conexiones");
  await expect(page.getByText("al entrar con su cuenta le salen los botones")).toBeVisible();
  for (const name of ["Conectar", "Vincular mi correo"]) await expect(page.getByRole("button", { name })).toHaveCount(0);
  await expect(page.getByRole("switch", { name: "Avisos por correo" })).toHaveCount(0);
  await sinDesborde(page, "conexiones-soporte");
});
