/* Excel de una tarjeta y estados de cuenta guardados en la base. API simulada, datos inventados. */
import { expect, test, type Page } from "@playwright/test";

const gasto = { Id: 2, Nombre: "Otros gastos", Tipo: "G", Icono: null, Color: "#1e3a8a" };
const tarjeta = { Id: 3, Banco: "BCP", Alias: "DORADA", Tipo: "C", Ultimos4: "5520", Marca: "VISA", Moneda: "PEN", LineaCredito: 5000, DiaCorte: 25, DiaPago: 20 };
const mov = (Id: number, Fecha: string, Monto: number, Descripcion: string) => ({ Id, UsuarioId: 1, CategoriaId: 2, Monto, Fecha: `${Fecha}T00:00:00.000Z`, Descripcion, TarjetaId: 3, categoria: gasto });
type Base = { Disponible: boolean; Tarjetas: Record<number, { cierres: object[]; pagos: object[] }> };

async function abrir(page: Page, transacciones: object[], base: Base, ui: object = {}) {
  const envios: { ruta: string; metodo: string; body: any }[] = [];
  await page.clock.setFixedTime(new Date(2027, 0, 1, 10));
  await page.addInitScript((estado) => {
    localStorage.setItem("cf_token", "prueba");
    localStorage.setItem("cf_user", JSON.stringify({ id: 1, nombre: "Usuario Demo", email: "demo@ejemplo.test" }));
    if (!localStorage.getItem("cf_ui")) localStorage.setItem("cf_ui", JSON.stringify({ state: { recorridoVisto: { 1: true }, ...estado }, version: 0 }));
  }, ui);
  await page.route("**/api/**", (r) => {
    const [, , recurso, id] = new URL(r.request().url()).pathname.split("/");
    const metodo = r.request().method();
    if (recurso === "events") return r.fulfill({ status: 200, contentType: "text/event-stream", body: "" });
    if (metodo !== "GET") {
      const body = r.request().postDataJSON();
      envios.push({ ruta: new URL(r.request().url()).pathname, metodo, body });
      if (recurso === "estados-tarjeta") base.Tarjetas[Number(id)] = body;
      return r.fulfill({ json: { mensaje: "Listo", Ids: [] } });
    }
    const datos: Record<string, unknown> = { transacciones, categorias: [gasto], tarjetas: [tarjeta], boletas: [], "importaciones/plantillas": [], "metas-ahorro": [], "estados-tarjeta": base };
    return r.fulfill({ json: datos[recurso] ?? {} });
  });
  await page.goto("/tarjetas?tarjeta=3");
  return envios;
}
const subir = async (page: Page, filas: string[]) => {
  await page.getByRole("button", { name: "Importar estado de cuenta" }).click();
  await page.getByRole("dialog").getByLabel(/Elegir archivo/).setInputFiles({ name: "movimientos.csv", mimeType: "text/csv", buffer: Buffer.from(["Fecha,Descripcion,Monto", ...filas].join("\n")) });
};

test("excel con las compras en negativo: el pago no se guarda ni cambia la compra parecida", async ({ page }) => {
  const envios = await abrir(page, [mov(1, "2026-12-27", 28.75, "OPERADOR APP MOVIL LIMA")], { Disponible: false, Tarjetas: {} });
  await subir(page, ["28/12/2026,PAGO BANCA MOVIL,1000.00", "27/12/2026,BODEGA LUNA,-20.00", "26/12/2026,TIENDA SOL,-15.50"]);
  const dialogo = page.getByRole("dialog");
  await expect(dialogo.getByText(/en negativo/)).toHaveCount(0); // sin duda, no se avisa
  await expect(dialogo.getByRole("button", { name: "¿Compras y pagos al revés?" })).toBeVisible();
  await expect(dialogo.getByText("Corrige lo que registró")).toHaveCount(0);
  await expect(dialogo.getByRole("checkbox")).toHaveCount(2); // el pago no se puede marcar
  for (const ancho of [320, 375, 1280]) {
    await page.setViewportSize({ width: ancho, height: 812 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    await page.waitForTimeout(250);
    await page.screenshot({ path: `test-results/signos-${ancho}.png` });
  }
  await dialogo.getByRole("button", { name: "Registrar gastos" }).click();
  await expect.poll(() => envios.filter((e) => e.ruta.includes("/transacciones")).length).toBe(1);
  const [envio] = envios.filter((e) => e.ruta.includes("/transacciones"));
  expect(envio.ruta).toContain("/importar");
  expect(envio.body.Movimientos.map((m: { Monto: number }) => m.Monto)).toEqual([20, 15.5]);
});

test("excel dudoso: pregunta cuales son las compras y respeta la respuesta", async ({ page }) => {
  await abrir(page, [], { Disponible: false, Tarjetas: {} }, { importarSolo: true });
  await subir(page, ["27/12/2026,BODEGA LUNA,20.00", "26/12/2026,TIENDA SOL,-30.00"]);
  const dialogo = page.getByRole("dialog");
  await expect(dialogo.getByRole("alert").filter({ hasText: "¿Cuáles son sus compras" })).toBeVisible();
  await dialogo.getByRole("button", { name: "Las negativas" }).click();
  await expect(dialogo.getByRole("checkbox", { name: "Registrar TIENDA SOL" })).toBeChecked();
  await expect(dialogo.getByRole("checkbox", { name: "Registrar BODEGA LUNA" })).not.toBeChecked();
});

test("lo reciente en positivo se registra solo como compra, sin preguntar", async ({ page }) => {
  const envios = await abrir(page, [mov(1, "2026-12-20", 23.83, "MP*TELEFONOSUR 01/06")], { Disponible: false, Tarjetas: {} }, { importarSolo: true });
  await subir(page, ["29/12/2026,FONDA ROSA,10.00", "28/12/2026,PAGO BANCA MOVIL,1000.00", "23/12/2026,BODEGA LUNA,-21.00", "20/12/2026,MP*TELEFONOSUR LIMA PE,-143.00"]);
  await expect.poll(() => envios.filter((e) => e.ruta.includes("/transacciones")).length).toBe(1);
  expect(envios.find((e) => e.ruta.includes("/transacciones"))!.body.Movimientos.map((m: { Monto: number }) => m.Monto)).toEqual([10, 21]);
});

test("solo muestra lo nuevo; lo que ya estaba queda a un toque", async ({ page }) => {
  const dias = ["10", "11", "12", "13", "14", "15", "16"];
  await abrir(page, dias.map((d, i) => mov(i + 1, `2026-12-${d}`, 20 + i, `KIOSKO ${d}`)), { Disponible: false, Tarjetas: {} });
  await subir(page, ["29/12/2026,FONDA ROSA,10.00", "28/12/2026,PAGO BANCA MOVIL,1000.00", ...dias.map((d, i) => `${d}/12/2026,KIOSKO ${d},-${20 + i}.00`)]);
  const filas = page.getByRole("dialog").getByRole("list", { name: "Consumos encontrados" }).getByRole("listitem");
  await expect(filas).toHaveCount(1);
  await expect(page.getByRole("dialog").getByRole("button", { name: "Retirar" })).toHaveCount(0);
  for (const ancho of [375, 1280]) {
    await page.setViewportSize({ width: ancho, height: 812 });
    await page.waitForTimeout(250);
    await page.screenshot({ path: `test-results/solo-nuevo-${ancho}.png` });
  }
  await page.getByRole("button", { name: "Mostrar todo (9)" }).click();
  await expect(filas).toHaveCount(9);
  // Si se equivoco, desde aqui se puede registrar
  await page.getByRole("checkbox", { name: "Registrar KIOSKO 10" }).check();
  await expect(page.getByRole("dialog").getByText("en 2 de 9")).toBeVisible();
});

const delBanco = { cierres: [{ hasta: "2026-12-27", total: 1500, utilizada: 2500, descontados: [] }], pagos: [] };
const lista = [mov(1, "2026-12-10", 1300, "TIENDA"), mov(2, "2026-12-20", 260, "TIENDA DOS"), mov(3, "2026-12-28", 1500, "PAGO BANCA MOVIL")];

test("en un equipo nuevo se ve el cierre y el total guardados en la base", async ({ page }) => {
  const envios = await abrir(page, lista, { Disponible: true, Tarjetas: { 3: delBanco } });
  await expect(page.getByText("Según su estado de cuenta del 27", { exact: false }).first()).toBeVisible();
  await expect(page.getByText(/1,000\.00/).filter({ visible: true }).first()).toBeVisible(); // 2,500 usados - 1,500 pagados
  expect(envios.filter((e) => e.ruta.includes("estados-tarjeta"))).toHaveLength(0); // solo leyo
});

test("pagado el mes, la ultima cuota sale terminada y las demas pasan al pago que sigue", async ({ page }) => {
  const conCuotas = [mov(1, "2026-12-10", 1200, "TIENDA"), mov(4, "2026-12-27", 200, "MP*TELEFONOSUR 06/06"), mov(5, "2026-12-27", 100, "MP*COCINAS 02/06")];
  const pago = { Disponible: true, Direccion: null, Enlace: null, UltimaLectura: null, Error: null, SinLeer: [], Anteriores: null, Movimientos: [], Pagos: [{ Id: 9, Fecha: "2026-12-28", Monto: 1500, CuentaId: null, TarjetaId: 3 }] };
  await abrir(page, conCuotas, { Disponible: true, Tarjetas: { 3: delBanco } });
  const cuotas = page.getByRole("region", { name: "Compras en cuotas" });
  // Sin pagar: las dos van en este pago
  await expect(cuotas).toContainText(/300\.00 en este pago/);
  await expect(cuotas).toContainText("Es la última");
  await page.route("**/api/buzon", (r) => r.fulfill({ json: pago }));
  await page.reload();
  await expect(cuotas).toContainText(/100\.00 en el pago del 20 feb/);
  await expect(cuotas.getByRole("listitem").filter({ hasText: "COCINAS" })).toContainText("Cuota 3 de 6");
  await expect(cuotas.getByRole("listitem").filter({ hasText: "TELEFONOSUR" })).toContainText(/Terminada.*Pagó las 6 cuotas\. Ya no la paga el 20 feb/);
  for (const ancho of [320, 375, 1280]) {
    await page.setViewportSize({ width: ancho, height: 812 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  }
});

test("lo que se pago de mas baja lo que debe en cuotas", async ({ page }) => {
  const conCuotas = [mov(1, "2026-12-10", 300, "TIENDA"), mov(4, "2026-12-20", 200, "LAVADORA SUR 01/06")];
  await abrir(page, conCuotas, { Disponible: true, Tarjetas: {} });
  const linea = page.getByRole("region", { name: "Línea de la tarjeta" });
  await expect(linea).toContainText(/Debe en total\s*S\/.1,500\.00/);
  await page.route("**/api/buzon", (r) => r.fulfill({ json: { Disponible: true, SinLeer: [], Movimientos: [], Pagos: [{ Id: 9, Fecha: "2026-12-28", Monto: 500, CuentaId: null, TarjetaId: 3 }, { Id: 10, Fecha: "2026-12-29", Monto: 600, CuentaId: null, TarjetaId: 3 }] } }));
  await page.reload();
  await expect(linea).toContainText(/Debe en total\s*S\/.400\.00/);
  // De las 5 que quedaban cubrio 3: la que viene es la 5
  await expect(page.getByRole("region", { name: "Compras en cuotas" })).toContainText(/Cuota 5 de 6.*Adelantó S\/.600\.00.*Queda 1 más: S\/.200\.00/);
});

test("lo que estaba solo en este navegador sube una vez a la base", async ({ page }) => {
  const base: Base = { Disponible: true, Tarjetas: {} };
  const envios = await abrir(page, lista, base, { estadosTarjeta: { 3: { cierres: [{ hasta: "2026-12-27", total: 1500 }], pagos: [] } }, lineaEstado: { 3: { hasta: "2026-12-27", utilizada: 2500, total: 1500, pagos: [] } } });
  await expect.poll(() => base.Tarjetas[3]).toEqual(delBanco);
  await page.reload();
  await expect(page.getByText("Según su estado de cuenta del 27", { exact: false }).first()).toBeVisible();
  await page.waitForTimeout(800);
  expect(envios.filter((e) => e.ruta.includes("estados-tarjeta"))).toHaveLength(1);
});

test("sin el script de la base todo sigue en este navegador", async ({ page }) => {
  const envios = await abrir(page, lista, { Disponible: false, Tarjetas: {} }, { lineaEstado: { 3: { hasta: "2026-12-27", utilizada: 2500, total: 1500, pagos: [] } } });
  await expect(page.getByText("Según su estado de cuenta del 27", { exact: false }).first()).toBeVisible();
  expect(envios).toHaveLength(0);
});
