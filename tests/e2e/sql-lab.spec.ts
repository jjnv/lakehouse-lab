import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const SOLUTION = [
  "SELECT c.country, SUM(o.amount) AS revenue",
  "FROM orders o JOIN customers c ON o.customer_id = c.customer_id",
  "WHERE o.status = 'paid'",
  "GROUP BY c.country",
  "ORDER BY revenue DESC",
].join("\n");

async function openLab(page: Page, path = "/sql-lab") {
  const response = await page.goto(path);
  expect(response?.status()).toBeLessThan(400);
  await expect(page.getByRole("status").filter({ hasText: "Motor listo." })).toBeVisible({ timeout: 20_000 });
  return page.getByLabel("Consulta SQL");
}

async function expectWcag22Aa(page: Page) {
  const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
  expect(result.violations, JSON.stringify(result.violations, null, 2)).toEqual([]);
}

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
});

test("ejecuta en el navegador con Ctrl+Enter y corrige en el servidor", async ({ page }) => {
  const editor = await openLab(page, "/sql-lab?reto=revenue-by-country");
  await editor.fill(SOLUTION);
  await editor.press("Control+Enter");
  const results = page.getByRole("region", { name: "Resultado" }).last();
  await expect(results.locator("caption")).toContainText("6 filas");
  await expect(results.getByRole("row")).toHaveCount(7);

  await page.getByRole("button", { name: "Comprobar solución" }).click();
  await expect(page.locator(".sql-lab-check")).toHaveText(/Correcto/);
  await expectWcag22Aa(page);
});

test("explica errores de sintaxis, escrituras y respuestas incorrectas", async ({ page }) => {
  const editor = await openLab(page, "/sql-lab?reto=revenue-by-country");
  await editor.fill("SELEC country FROM customers");
  await page.getByRole("button", { name: "Ejecutar" }).click();
  const error = page.locator(".sql-lab-results").getByRole("alert");
  await expect(error).toContainText("La consulta no se puede analizar");

  await editor.fill("DROP TABLE orders");
  await page.getByRole("button", { name: "Ejecutar" }).click();
  await expect(error).toContainText("El laboratorio es de solo lectura");

  await editor.fill(SOLUTION.replace("DESC", "ASC"));
  await page.getByRole("button", { name: "Comprobar solución" }).click();
  await expect(page.locator(".sql-lab-check")).toHaveText(/orden/);
});

test("cambia de reto con enlace compartible y recuerda el borrador", async ({ page }) => {
  const editor = await openLab(page);
  await page.getByRole("link", { name: /Estado actual desde CDC/ }).click();
  await expect(page).toHaveURL(/\/sql-lab\?reto=cdc-latest-state$/);
  await expect(page.getByRole("heading", { level: 3, name: "Estado actual desde CDC" })).toBeFocused();
  await expect(page.locator(".sql-lab-schema summary")).toContainText(["customer_changes"]);

  await editor.fill("SELECT * FROM customer_changes");
  await page.reload();
  await expect(page.getByLabel("Consulta SQL")).toHaveValue("SELECT * FROM customer_changes");
});

test("un reto desconocido o hostil vuelve al primero", async ({ page }) => {
  await openLab(page, "/sql-lab?reto=__proto__");
  await expect(page.getByRole("link", { name: /Ingresos por país/ })).toHaveAttribute("aria-current", "page");
});

test("cumple WCAG 2.2 AA en el tema oscuro", async ({ page, context, baseURL }) => {
  await context.addCookies([{ name: "lakehouse_theme", value: "dark", url: baseURL! }]);
  const editor = await openLab(page);
  await editor.press("Control+Enter");
  await expect(page.locator(".sql-lab-results caption")).toBeVisible();
  await expectWcag22Aa(page);
});
