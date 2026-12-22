import { expect, test, type Page } from "@playwright/test";

async function waitForWorkspace(page: Page) {
  await expect(page.locator(".ent-state-card")).toHaveCount(0, { timeout: 20_000 });
  await expect(page.locator("main#main-content")).toBeVisible();
}

/** Contraste WCAG entre el texto de un elemento y su propio fondo (ambos opacos). */
async function ownContrast(page: Page, selector: string) {
  return page.locator(selector).first().evaluate((element) => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 1;
    const context = canvas.getContext("2d", { willReadFrequently: true })!;
    const luminance = (color: string) => {
      context.fillStyle = color;
      context.fillRect(0, 0, 1, 1);
      const [r, g, b] = [...context.getImageData(0, 0, 1, 1).data].map((value) => {
        const channel = value / 255;
        return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const style = getComputedStyle(element);
    const [first, second] = [luminance(style.color), luminance(style.backgroundColor)];
    return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05);
  });
}

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
});

for (const mode of [{ slug: "associate", required: 12 }, { slug: "professional", required: 32 }]) {
  test(`el simulacro ${mode.slug} explica qué falta en lugar de fallar al iniciarlo`, async ({ page }) => {
    await page.goto(`/simulacro/${mode.slug}`);
    await waitForWorkspace(page);
    const requirement = page.locator(".ent-assessment-requirement");
    await expect(requirement).toContainText(`0/${mode.required} módulos superados`);
    await expect(requirement.getByRole("progressbar")).toHaveAttribute("aria-valuemax", String(mode.required));
    await expect(requirement.getByRole("link", { name: "Continuar mi plan" })).toHaveAttribute("href", "/mi-aprendizaje");
    await expect(page.getByRole("button", { name: "Iniciar intento" })).toHaveCount(0);
    await expect(page.locator(".ent-save-state")).toHaveCount(0);
  });
}

test("el test de un módulo sin actividad dice qué completar y lleva a las lecciones", async ({ page }) => {
  await page.goto("/curso/data-intelligence-platform-y-arquitectura-lakehouse?section=quiz");
  await waitForWorkspace(page);
  const requirement = page.locator(".ent-assessment-requirement");
  await expect(requirement).toContainText("Completa las lecciones y el laboratorio");
  await expect(requirement).toContainText("0/6 actividades completadas");
  await requirement.getByRole("link", { name: "Ir a las lecciones" }).click();
  await expect(page.locator("#course-panel-lessons")).toBeVisible();
});

test("los resultados del buscador quedan dentro de la ventana", async ({ page }) => {
  await page.goto("/catalogo");
  await expect(page.locator(".ent-catalog-filters:not([inert])")).toBeVisible();
  await page.keyboard.press("Control+k");
  await page.locator(".ent-global-search input").fill("delta");
  const popover = page.locator(".ent-search-popover");
  await expect(popover.locator(".ent-search-result").first()).toBeVisible();
  const box = (await popover.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(page.viewportSize()!.width);
});

for (const theme of ["light", "dark"]) {
  test(`el filtro activo del glosario se lee en el tema ${theme}`, async ({ page, context, baseURL }) => {
    await context.addCookies([{ name: "lakehouse_theme", value: theme, url: baseURL! }]);
    await page.goto("/glosario");
    expect(await ownContrast(page, '.public-glossary-chips button[aria-pressed="true"]')).toBeGreaterThanOrEqual(4.5);
  });
}

test("la cabecera pública cabe en una fila en móvil y el logotipo conserva su nombre", async ({ page }) => {
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/");
    const brand = page.getByRole("link", { name: /Lakehouse Lab, ir a la portada/u });
    const menu = page.getByRole("button", { name: "Menú" });
    const action = page.locator(".public-header-action");
    await expect(menu).toBeVisible();
    const boxes = await Promise.all([brand, menu, action].map(async (item) => (await item.boundingBox())!));
    const centers = boxes.map((box) => box.y + box.height / 2);
    expect(Math.max(...centers) - Math.min(...centers), `${width}px`).toBeLessThan(6);
    expect(boxes[0].x + boxes[0].width, `${width}px`).toBeLessThanOrEqual(boxes[1].x);
    expect(await page.evaluate(() => document.documentElement.scrollWidth), `${width}px`).toBeLessThanOrEqual(width);
  }
});

test("restaurar la consulta de SQL Lab se puede deshacer", async ({ page }) => {
  await page.goto("/sql-lab");
  await expect(page.getByRole("status").filter({ hasText: "Motor listo." })).toBeVisible({ timeout: 20_000 });
  const editor = page.getByLabel("Consulta SQL");
  await editor.fill("SELECT 42 AS mi_trabajo");
  await page.getByRole("button", { name: "Restaurar consulta inicial" }).click();
  await expect(editor).not.toHaveValue("SELECT 42 AS mi_trabajo");
  await page.getByRole("button", { name: "Deshacer" }).click();
  await expect(editor).toHaveValue("SELECT 42 AS mi_trabajo");
  await expect(editor).toBeFocused();
  await expect(page.getByRole("button", { name: "Deshacer" })).toHaveCount(0);
});

test("reiniciar una incidencia con acciones hechas pide confirmación", async ({ page }) => {
  await page.goto("/playground/scenario/auto-loader-schema-drift");
  await expect(page.locator(".pg-workspace[aria-busy='false']")).toBeVisible();
  const actionsTab = page.locator(".pg-panel-switch").getByRole("button", { name: "Acciones" });
  if (await actionsTab.isVisible()) await actionsTab.click();
  await page.getByRole("button", { name: /^Leer el error/u }).click();
  await expect(page.locator(".pg-clock")).not.toContainText("06:40");

  page.once("dialog", (dialog) => dialog.dismiss());
  await page.getByRole("button", { name: "Reiniciar" }).click();
  await expect(page.locator(".pg-clock")).not.toContainText("06:40");

  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Reiniciar" }).click();
  await expect(page.locator(".pg-clock")).toContainText("06:40");
});

test("el catálogo cuenta los filtros plegados y permite limpiarlos", async ({ page }) => {
  await page.goto("/catalogo?level=professional");
  const summary = page.locator(".ent-more-filters > summary");
  await expect(summary).toContainText("1 activo");
  // El título es un enlace, pero se lee como título: conserva la tipografía de su encabezado.
  const title = page.locator(".ent-module-row-main h2").first();
  const typography = (element: Element) => { const { fontSize, fontWeight, fontFamily } = getComputedStyle(element); return { fontSize, fontWeight, fontFamily }; };
  expect(await title.locator("a").evaluate(typography)).toEqual(await title.evaluate(typography));
  await page.getByRole("button", { name: "Limpiar filtros" }).click();
  await expect(summary).not.toContainText("activo");
  await expect(page).toHaveURL(/\/catalogo$/u);
});

test("con lecciones y laboratorio hechos el test se abre, y un fallo sin conexión no deja avisos fijos", async ({ browser, baseURL }, testInfo) => {
  test.setTimeout(90_000);
  const viewport = testInfo.project.use.viewport;
  // Espacio propio: completa actividades sin alterar la sesión compartida por el resto de pruebas.
  const context = await browser.newContext({ extraHTTPHeaders: {}, reducedMotion: "reduce", ...(viewport ? { viewport } : {}) });
  try {
    const page = await context.newPage();
    const course = `${baseURL}/curso/data-intelligence-platform-y-arquitectura-lakehouse`;
    await page.goto(`${baseURL}/entrar?return_to=%2Finicio`);
    for (let lesson = 1; lesson <= 5; lesson += 1) {
      await page.goto(`${course}/m01-l${lesson}`);
      await waitForWorkspace(page);
      await page.locator(`#lesson-m01-l${lesson} footer .ent-primary-action`).click();
      await expect(page.getByRole("button", { name: "Lección completada" })).toBeDisabled();
    }

    await page.goto(`${course}?section=quiz`);
    await waitForWorkspace(page);
    const requirement = page.locator(".ent-assessment-requirement");
    await expect(requirement).toContainText("5/6 actividades completadas");
    await requirement.getByRole("link", { name: "Ir al laboratorio" }).click();
    const attestation = page.locator(".ent-attestation");
    await expect(attestation.getByRole("checkbox").first()).toBeEnabled();
    for (const check of await attestation.getByRole("checkbox").all()) await check.check();
    await attestation.locator(".ent-primary-action").click();
    await expect(attestation.getByRole("checkbox").first()).toBeDisabled();

    await page.goto(`${course}?section=quiz`);
    await waitForWorkspace(page);
    const start = page.getByRole("button", { name: "Iniciar intento" });
    await expect(start).toBeEnabled();
    await expect(requirement).toHaveCount(0);

    await context.setOffline(true);
    await start.click();
    await expect(page.getByText("Sin conexión").first()).toBeVisible();
    await expect(page.getByText("No se pudo guardar")).toHaveCount(0);
    await context.setOffline(false);
    await start.click();
    await expect(page.locator(".ent-question-list fieldset").first()).toBeVisible();
    await expect(page.getByText("Sin conexión")).toHaveCount(0);
  } finally {
    await context.close();
  }
});
