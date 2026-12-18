import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const darkRoutes = [
  { path: "/", workspace: false },
  { path: "/fundamentos", workspace: false },
  { path: "/catalogo", workspace: true },
  { path: "/curso/data-intelligence-platform-y-arquitectura-lakehouse/m01-l1", workspace: true },
  { path: "/simulacro/associate", workspace: true },
  { path: "/playground", workspace: true },
  { path: "/ajustes", workspace: true },
] as const;

async function expectWcag22Aa(page: Page) {
  const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
  expect(result.violations, JSON.stringify(result.violations, null, 2)).toEqual([]);
}

test.describe.configure({ mode: "serial" });
test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
});

for (const route of darkRoutes) {
  test(`${route.path} cumple WCAG 2.2 AA con el tema oscuro`, async ({ page, context, baseURL }) => {
    await context.addCookies([{ name: "lakehouse_theme", value: "dark", url: baseURL! }]);
    const response = await page.goto(route.path);
    expect(response?.status()).toBeLessThan(400);
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    if (route.workspace) await expect(page.locator(".ent-state-card")).toHaveCount(0, { timeout: 20_000 });
    await expectWcag22Aa(page);
  });
}

test("sin cookie el tema sigue al sistema y una cookie inválida se ignora", async ({ page, context, baseURL }) => {
  await page.goto("/");
  await expect(page.locator("html")).not.toHaveAttribute("data-theme", /.+/);
  const lightBackground = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  await page.emulateMedia({ colorScheme: "dark" });
  const darkBackground = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  expect(lightBackground).not.toBe(darkBackground);

  await context.addCookies([{ name: "lakehouse_theme", value: "<script>", url: baseURL! }]);
  await page.goto("/");
  await expect(page.locator("html")).not.toHaveAttribute("data-theme", /.+/);
});

test("el selector de tema aplica la elección, la recuerda y vuelve al sistema", async ({ page, context }) => {
  await page.goto("/");
  const switcher = page.locator(".public-footer .ll-theme-switcher");
  await switcher.getByRole("button", { name: "Oscuro" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(switcher.getByRole("button", { name: "Oscuro" })).toHaveAttribute("aria-pressed", "true");
  expect((await context.cookies()).find((cookie) => cookie.name === "lakehouse_theme")?.value).toBe("dark");

  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");

  await switcher.getByRole("button", { name: "Sistema" }).click();
  await expect(page.locator("html")).not.toHaveAttribute("data-theme", /.+/);
  expect((await context.cookies()).some((cookie) => cookie.name === "lakehouse_theme")).toBe(false);
});
