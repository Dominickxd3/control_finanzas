/* Listas tocadas con el dedo, como en un celular. */
import { expect, test, type Locator, type Page } from "@playwright/test";

const cat = (Id: number, Nombre: string, Tipo: string) => ({ Id, Nombre, Tipo, Icono: null, Color: "#1e3a8a" });
const base = { Moneda: "PEN", LineaCredito: null, DiaCorte: null, DiaPago: null, Marca: "VISA" };
const DATOS: Record<string, unknown> = {
  transacciones: [], boletas: [], "importaciones/plantillas": [], "metas-ahorro": [], "plan-mensual": { Ingreso: 2000, Gasto: 1000 }, categorias: [cat(1, "Sueldo", "I"), cat(2, "Alimentacion", "G"), cat(3, "Transporte", "G")],
  tarjetas: [{ ...base, Id: 1, Banco: "BBVA", Alias: "AZUL", Tipo: "D", Ultimos4: "4821" }, { ...base, Id: 2, Banco: "Interbank", Alias: "COMPRAS", Tipo: "C", Ultimos4: "0937", DiaCorte: 10, DiaPago: 5 }],
};

/** `safari`: como en el iPhone, al soltar el dedo el campo pierde el foco antes de que llegue el clic */
async function abrir(page: Page, safari: boolean) {
  const enviados: { url: string; datos: Record<string, unknown> }[] = [];
  await page.addInitScript((safari) => {
    localStorage.setItem("cf_token", "prueba");
    localStorage.setItem("cf_user", JSON.stringify({ id: 1, nombre: "Usuario Demo", email: "demo@ejemplo.test" }));
    localStorage.setItem("cf_ui", JSON.stringify({ state: { recorridoVisto: { 1: true } }, version: 0 }));
    if (safari) document.addEventListener("pointerup", (e) => { if ((e.target as Element).closest('[role="option"]')) (document.querySelector('[role="dialog"]') as HTMLElement | null)?.focus(); }, true);
  }, safari);
  await page.route("**/api/**", (r) => {
    const ruta = new URL(r.request().url()).pathname;
    if (ruta.endsWith("/events")) return r.fulfill({ contentType: "text/event-stream", body: "" });
    if (r.request().method() === "POST") enviados.push({ url: ruta, datos: r.request().postDataJSON() });
    return r.fulfill({ json: r.request().method() === "POST" ? { Id: 9 } : (DATOS[ruta.split("/")[2]] ?? {}) });
  });
  return enviados;
}
async function tocar(page: Page, l: Locator) {
  await l.scrollIntoViewIfNeeded();
  await page.waitForTimeout(250); // termina de abrirse
  const c = (await l.boundingBox())!;
  await page.touchscreen.tap(c.x + Math.min(90, c.width / 2), c.y + c.height / 2);
}

for (const [equipo, ancho, alto, safari] of [["iPhone", 390, 844, true], ["Android", 360, 740, false], ["celular chico", 320, 568, true], ["con el teclado abierto", 390, 420, true]] as const)
  test.describe(equipo, () => {
    test.use({ hasTouch: true, isMobile: true, viewport: { width: ancho, height: alto } });

    test("registrar una tarjeta nueva", async ({ page }) => {
      const enviados = await abrir(page, safari);
      await page.goto("/tarjetas");
      await page.getByRole("button", { name: "Agregar tarjeta" }).tap();
      const d = page.getByRole("dialog");
      const lista = d.locator('li[role="option"]'); // sin las de Tipo, Moneda y Marca
      await d.getByLabel("Banco").tap();
      await tocar(page, lista.filter({ hasText: "Interbank" }));
      await expect(d.getByLabel("Banco")).toHaveValue("Interbank");
      await expect(lista).toHaveCount(0);
      await d.getByLabel("Alias").tap();
      const producto = lista.nth(3);
      const nombre = (await producto.locator("span.truncate").textContent())!;
      await tocar(page, producto);
      await expect(d.getByLabel("Alias")).toHaveValue(nombre);
      // Tocar fuera cierra la lista sin cambiar lo elegido ni cerrar la ventana
      await d.getByLabel("Banco").tap();
      await expect(lista.first()).toBeVisible();
      await d.getByLabel("Últimos 4 dígitos").focus();
      await expect(lista).toHaveCount(0);
      await d.getByLabel("Banco").tap();
      await d.getByRole("heading", { name: "Agregar tarjeta" }).tap();
      await expect(lista).toHaveCount(0);
      await expect(d.getByLabel("Banco")).toHaveValue("Interbank");
      await d.getByLabel("Últimos 4 dígitos").fill("1234");
      await d.getByLabel("Tipo").selectOption("C");
      await d.getByLabel("Moneda").selectOption("USD");
      await d.getByLabel("Marca (opcional)").selectOption("VISA");
      await d.getByRole("button", { name: "Agregar tarjeta" }).tap();
      await expect(d).toBeHidden();
      expect(enviados[0]).toMatchObject({ url: "/api/tarjetas", datos: { Banco: "Interbank", Ultimos4: "1234", Tipo: "C", Moneda: "USD", Marca: "VISA" } });
    });

    test("billetera, cambio de tarjeta y gasto", async ({ page }) => {
      const enviados = await abrir(page, safari);
      await page.goto("/tarjetas");
      await page.getByRole("button", { name: "Agregar billetera" }).tap();
      const d = page.getByRole("dialog");
      await d.getByLabel("Billetera", { exact: true }).tap();
      await tocar(page, d.getByRole("option", { name: "Yape" }));
      await expect(d.getByLabel("Billetera", { exact: true })).toHaveValue("Yape");
      await tocar(page, d.getByText(/BBVA/).first());
      await expect(d.getByRole("radio", { name: /BBVA/ })).toBeChecked();
      await d.getByRole("button", { name: "Agregar", exact: true }).tap();
      await expect(d).toBeHidden();
      expect(enviados[0].datos).toMatchObject({ Banco: "Yape", Tipo: "B", VinculadaId: 1 });

      // Las otras listas con imagen: categoria y tarjeta de un gasto
      await page.goto("/transacciones");
      await page.getByRole("button", { name: "Nueva transacción" }).first().tap();
      const listas = d.getByRole("combobox");
      const n = await listas.count();
      expect(n).toBeGreaterThan(0);
      for (let i = 0; i < n; i++) {
        await listas.nth(i).tap();
        const o = page.getByRole("option").last();
        const texto = (await o.textContent())!.trim();
        await tocar(page, o);
        await expect(page.getByRole("option")).toHaveCount(0);
        await expect(listas.nth(i)).toContainText(texto);
      }
    });
  });
