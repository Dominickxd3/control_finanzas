import type { Locator, Page } from "@playwright/test";

/** Elige en el calendario de meses. Sin mes, todo el año (o todos los meses). */
export async function elegirMes(page: Page, anio: string, mes?: string) {
  await page.getByRole("button", { name: /^Mes: / }).click();
  const panel = page.getByRole("dialog", { name: "Elegir mes" });
  for (let i = 0; i < 10; i++) {
    const visto = Number(await panel.getByText(/^\d{4}$/).textContent());
    if (visto === Number(anio)) break;
    await panel.getByRole("button", { name: visto > Number(anio) ? "Año anterior" : "Año siguiente" }).click();
  }
  await panel.getByRole("button", { name: mes ? `${mes} de ${anio}` : /^Todo/ }).click();
  await panel.waitFor({ state: "hidden" });
}

/** Elige en una lista de tarjetas. */
export async function elegirTarjeta(page: Page, campo: Locator, nombre: string | RegExp) {
  await campo.click();
  await page.getByRole("option", { name: nombre }).click();
}
