/* Dos equipos de la misma persona a la vez, contra un servidor de prueba que si mantiene abierta la conexion de avisos. */
import { createServer, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { expect, test, type Browser } from "@playwright/test";

const hoy = new Date().toLocaleDateString("sv-SE");
const comida = { Id: 2, Nombre: "Alimentacion", Tipo: "G", Icono: null, Color: "#1e3a8a" };

/** `retiene`: como un servidor intermedio que guarda los avisos y no los deja pasar */
async function servidor(retiene = false) {
  const gastos: object[] = [];
  const oyentes = new Set<ServerResponse>();
  const ingresos: Record<string, unknown>[] = [];
  const s: Server = createServer((req, res) => {
    const ruta = new URL(req.url!, "http://x").pathname.replace("/api/", "");
    const cabeceras = { "Access-Control-Allow-Origin": req.headers.origin ?? "*", "Access-Control-Allow-Credentials": "true", "Access-Control-Allow-Headers": "authorization,content-type", "Access-Control-Allow-Methods": "*" };
    if (ruta === "events" && req.method === "GET") {
      if (retiene) return;
      res.writeHead(200, { ...cabeceras, "Content-Type": "text/event-stream" });
      res.write("event: ping\ndata: {}\n\n");
      oyentes.add(res);
      req.on("close", () => oyentes.delete(res));
      return;
    }
    let cuerpo = "";
    req.on("data", (d) => (cuerpo += d)).on("end", () => {
      const json = (x: unknown) => { res.writeHead(200, { ...cabeceras, "Content-Type": "application/json" }); res.end(JSON.stringify(x)); };
      if (req.method === "POST" && ruta === "auth/login") { ingresos.push(JSON.parse(cuerpo)); return json({ accessToken: "prueba", user: { id: 1, nombre: "Usuario Demo", email: "demo@ejemplo.test" } }); }
      if (req.method === "POST" && ruta === "transacciones") {
        gastos.push({ ...JSON.parse(cuerpo), Id: gastos.length + 1, UsuarioId: 1, Fecha: `${hoy}T00:00:00.000Z`, categoria: comida });
        for (const o of oyentes) o.write('data: {"recurso":"transacciones"}\n\n');
        return json({ Id: gastos.length });
      }
      json(ruta === "transacciones" ? gastos : ruta === "categorias" ? [comida] : /^(?:tarjetas|metas-ahorro|boletas|auth\/sesiones)$/.test(ruta) ? [] : ruta === "auth/perfil" ? { id: 1, nombre: "Usuario Demo", email: "demo@ejemplo.test", bloqueados: [], admin: false } : {});
    });
  });
  await new Promise<void>((listo) => s.listen(0, "127.0.0.1", listo));
  return { s, gastos, ingresos, puerto: (s.address() as AddressInfo).port };
}

async function equipo(browser: Browser, puerto: number, ancho: number, conSesion = true) {
  const contexto = await browser.newContext({ viewport: { width: ancho, height: 800 }, serviceWorkers: "block" });
  const page = await contexto.newPage();
  if (conSesion) await page.addInitScript(() => {
    localStorage.setItem("cf_token", "prueba");
    localStorage.setItem("cf_user", JSON.stringify({ id: 1, nombre: "Usuario Demo", email: "demo@ejemplo.test" }));
    localStorage.setItem("cf_ui", JSON.stringify({ state: { recorridoVisto: { 1: true } }, version: 0 })); // sin el recorrido de la primera vez
  });
  await page.route("**/api/**", (r) => { const u = new URL(r.request().url()); return r.continue({ url: `http://127.0.0.1:${puerto}${u.pathname}${u.search}` }); });
  return page;
}

for (const retiene of [false, true]) {
  test(`lo que se agrega en el celular sale solo en la computadora${retiene ? ", aunque los avisos no lleguen" : ""}`, async ({ browser }) => {
    test.setTimeout(75_000);
    const { s, puerto } = await servidor(retiene);
    const [pc, celular] = [await equipo(browser, puerto, 1280), await equipo(browser, puerto, 390)];
    await pc.goto("/transacciones");
    await celular.goto("/transacciones");
    await expect(pc.getByText("0 movimientos")).toBeVisible();
    await pc.evaluate(() => { (window as unknown as { sinRecargar: boolean }).sinRecargar = true; });
    await celular.getByRole("button", { name: "Nueva transacción" }).click();
    const d = celular.getByRole("dialog");
    await d.getByLabel("Monto").fill("12.5");
    await d.getByLabel("Categoría").click();
    await celular.getByRole("option", { name: "Alimentacion" }).click();
    await d.getByLabel(/Descripción/).fill("Desde el celular");
    await d.getByRole("button", { name: /^(Guardar|Registrar)/ }).click();
    await expect(d).toBeHidden();
    await expect(pc.getByText("Desde el celular")).toBeVisible({ timeout: retiene ? 35_000 : 3000 });
    expect(await pc.evaluate(() => (window as unknown as { sinRecargar?: boolean }).sinRecargar)).toBe(true);
    await pc.context().close();
    await celular.context().close();
    s.closeAllConnections();
    s.close();
  });
}

test("el mismo navegador se identifica igual cada vez que ingresa; otro, distinto", async ({ browser }) => {
  const { s, puerto, ingresos } = await servidor();
  const entrar = async (page: Awaited<ReturnType<typeof equipo>>) => {
    await page.goto("/login");
    await page.getByLabel(/Correo/).fill("demo@ejemplo.test");
    await page.getByLabel("Contraseña", { exact: true }).fill("clave-de-prueba");
    await page.getByRole("button", { name: /^(Ingresar|Entrar|Iniciar)/ }).click();
    await expect(page).not.toHaveURL(/login/);
  };
  const [pc, celular] = [await equipo(browser, puerto, 1280, false), await equipo(browser, puerto, 390, false)];
  await entrar(pc);
  await pc.evaluate(() => { localStorage.removeItem("cf_token"); localStorage.removeItem("cf_user"); });
  await entrar(pc);
  await entrar(celular);
  const [uno, dos, tres] = ingresos.map((i) => i.Equipo as string);
  expect(uno).toMatch(/^[0-9a-f]{32}$/);
  expect(dos).toBe(uno);
  expect(tres).not.toBe(uno);
  s.closeAllConnections();
  s.close();
});
