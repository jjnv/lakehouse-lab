import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const LESSON = "/curso/data-intelligence-platform-y-arquitectura-lakehouse/m01-l1";
const SCENARIO = "/playground/scenario/uc-permissions-run-as";

function collectRenderErrors(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error" && /THREE|WebGL|shader|GLSL/i.test(message.text())) errors.push(message.text());
  });
  return errors;
}

async function hasWebGL2(page: Page) {
  return page.evaluate(() => Boolean(document.createElement("canvas").getContext("webgl2")));
}

test.describe.configure({ mode: "serial" });

test("la portada renderiza la carta batimétrica en GLSL sin errores de shader y se puede pausar", async ({ page }) => {
  const errors = collectRenderErrors(page);
  await page.goto("/");
  test.skip(!(await hasWebGL2(page)), "El navegador de pruebas no ofrece WebGL2");
  const stage = page.locator(".carta-chart .ll-scene-stage");
  await stage.scrollIntoViewIfNeeded();
  await expect(stage).toHaveAttribute("data-scene-state", "ready", { timeout: 20_000 });
  await expect(stage.locator("canvas")).toHaveAttribute("aria-hidden", "true");
  await expect(page.locator(".carta-chart-overlay")).toHaveAttribute("aria-hidden", "true");
  const toggle = stage.getByRole("button", { name: "Pausar animación" });
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
  // El botón es un círculo en la esquina superior derecha, no una franja estirada por estilos ajenos.
  const [toggleBox, stageBox] = [await toggle.boundingBox(), await stage.boundingBox()];
  expect(toggleBox!.height).toBeLessThan(60);
  expect(toggleBox!.y - stageBox!.y).toBeLessThan(40);
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  await toggle.press("Enter");
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
  // La leyenda entra con una animación escalonada; se pasa el puntero cuando ya está quieta.
  const goldLayer = page.locator(".public-home-layers li[data-tone='gold']");
  await goldLayer.evaluate((element) => Promise.all(element.getAnimations().map((animation) => animation.finished)));
  await goldLayer.hover();
  await page.waitForTimeout(300);
  expect(errors).toEqual([]);
});

test("con movimiento reducido la escena de la lección empieza en pausa y conserva su explicación", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const errors = collectRenderErrors(page);
  await page.goto(LESSON);
  await expect(page.locator(".ll-lesson-scene figcaption")).toContainText("Flujo medallion");
  test.skip(!(await hasWebGL2(page)), "El navegador de pruebas no ofrece WebGL2");
  const stage = page.locator(".ll-lesson-scene .ll-scene-stage");
  await stage.scrollIntoViewIfNeeded();
  await expect(stage).toHaveAttribute("data-scene-state", "ready", { timeout: 20_000 });
  await expect(stage.getByRole("button", { name: "Pausar animación" })).toHaveAttribute("aria-pressed", "true");
  await expect(stage.locator(".ll-scene-labels span")).toHaveCount(6);
  expect(errors).toEqual([]);
});

test("sin WebGL se muestra el diagrama equivalente y el componente afectado", async ({ page }) => {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext as (this: HTMLCanvasElement, ...args: unknown[]) => unknown;
    // Se fuerza la ausencia de WebGL para probar la alternativa.
    Object.defineProperty(HTMLCanvasElement.prototype, "getContext", {
      configurable: true,
      value(this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
        return /webgl/i.test(type) ? null : original.call(this, type, ...rest);
      },
    });
  });
  const errors = collectRenderErrors(page);
  await page.goto(SCENARIO);
  const stage = page.locator(".ll-platform-scene .ll-scene-stage");
  await stage.scrollIntoViewIfNeeded();
  await expect(stage).toHaveAttribute("data-scene-state", "unsupported");
  await expect(stage.locator("canvas")).toHaveCount(0);
  await expect(stage.getByRole("button")).toHaveCount(0);
  await expect(stage.locator(".ll-scene-diagram .is-hot text")).toHaveText("Unity Catalog");
  await expect(page.locator(".ll-platform-scene figcaption")).toContainText("El incidente empieza en Unity Catalog");

  await page.goto("/");
  await expect(page.locator(".carta-chart .ll-scene-stage")).toHaveAttribute("data-scene-state", "unsupported");
  await expect(page.locator(".carta-chart .ll-scene-stage")).toBeHidden();
  // Sin WebGL la carta conserva sus isóbatas y la derrota en SVG, y la leyenda sigue visible.
  await expect(page.locator(".carta-chart-contours path").first()).toBeVisible();
  await expect(page.locator(".carta-chart-route")).toBeVisible();
  await expect(page.locator(".public-home-layers li")).toHaveCount(5);
  expect(errors).toEqual([]);
});

for (const theme of ["light", "dark"] as const) {
  test(`el mapa 3D del Playground cumple WCAG 2.2 AA (${theme})`, async ({ page, context, baseURL }) => {
    await context.addCookies([{ name: "lakehouse_theme", value: theme, url: baseURL! }]);
    await page.goto(SCENARIO);
    const stage = page.locator(".ll-platform-scene .ll-scene-stage");
    await stage.scrollIntoViewIfNeeded();
    await expect(stage).toHaveAttribute("data-scene-state", /ready|unsupported/, { timeout: 20_000 });
    const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
    expect(result.violations, JSON.stringify(result.violations, null, 2)).toEqual([]);
  });
}
