// Regenera las capturas del README (docs/capturas/) y la imagen social (public/og-public.png).
//
// Uso, con la aplicación ya arrancada (mejor el build de producción):
//   npm run build && npm start
//   node scripts/capturas.mjs http://127.0.0.1:3000
// Si el Chromium de Playwright no está instalado, indica otro con CHROMIUM_PATH.
import { mkdir } from "node:fs/promises";
import { chromium } from "@playwright/test";

const base = (process.argv[2] ?? "http://127.0.0.1:3000").replace(/\/$/, "");
const outDir = new URL("../docs/capturas/", import.meta.url);
const ogFile = new URL("../public/og-public.png", import.meta.url);

const DESKTOP = { width: 1440, height: 900 };
const TALL = { width: 1440, height: 1440 };
const PHONE = { width: 390, height: 844 };

// Movimiento reducido: escenas en pausa, sin revelados a medio animar ni pings.
const SHOTS = [
  { file: "portada-claro.png", path: "/", theme: "light", viewport: DESKTOP },
  { file: "portada-oscuro.png", path: "/", theme: "dark", viewport: DESKTOP },
  { file: "temario.png", path: "/catalogo", theme: "light", viewport: DESKTOP },
  { file: "leccion.png", path: "/curso/data-intelligence-platform-y-arquitectura-lakehouse/m01-l1", theme: "light", viewport: DESKTOP },
  { file: "playground.png", path: "/playground/scenario/auto-loader-schema-drift", theme: "dark", viewport: TALL },
  { file: "sql-lab.png", path: "/sql-lab", theme: "light", viewport: TALL, run: true },
  { file: "movil.png", path: "/", theme: "light", viewport: PHONE, scale: 2 },
];

const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || undefined,
  // WebGL por software para que la carta y los grafos se dibujen también sin GPU.
  args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
});

async function open({ path, theme, viewport, scale = 1 }) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: scale, colorScheme: theme, reducedMotion: "reduce", locale: "es-ES" });
  await context.addCookies([{ name: "lakehouse_theme", value: theme, url: base }]);
  const page = await context.newPage();
  const response = await page.goto(base + path, { waitUntil: "networkidle" });
  if (!response?.ok()) throw new Error(`${path}: HTTP ${response?.status()}`);
  // Espera a que cada escena WebGL termine de cargar (o caiga a su diagrama SVG).
  await page.waitForFunction(() => [...document.querySelectorAll("[data-scene-state]")]
    .every((stage) => !["idle", "loading"].includes(stage.getAttribute("data-scene-state") ?? "")), null, { timeout: 20_000 })
    .catch(() => {});
  await page.evaluate(() => document.fonts.ready);
  return { context, page };
}

await mkdir(outDir, { recursive: true });

for (const shot of SHOTS) {
  const { context, page } = await open(shot);
  if (shot.run) {
    await page.getByRole("button", { name: "Ejecutar", exact: true }).click();
    await page.locator(".sql-lab-results table").waitFor({ timeout: 20_000 });
    await page.evaluate(() => window.scrollTo(0, 0));
  }
  await page.waitForTimeout(600);
  await page.screenshot({ path: new URL(shot.file, outDir).pathname });
  console.log(`docs/capturas/${shot.file}`);
  await context.close();
}

// Imagen social 1734×907: titular, carta y leyenda de capas; sin cabecera ni llamadas a la acción.
{
  const { context, page } = await open({ path: "/", theme: "light", viewport: { width: 1734, height: 907 } });
  await page.addStyleTag({ content: `
    .public-header, .ll-scene-toggle, .carta-hero-lead, .public-actions, .carta-hero-first, .carta-hero-copy .public-trust, .ll-skip-link { display: none !important; }
    html, body { overflow: hidden !important; }
    .public-site > main { padding: 0 !important; margin: 0 !important; max-width: none !important; width: 100% !important; }
    .carta-hero { min-height: 907px !important; margin: 0 !important; max-width: none !important; width: 100% !important; border: 0 !important; border-radius: 0 !important; }
    .carta-hero-copy .public-kicker { font-size: 24px !important; margin-bottom: 10px !important; }
    .og-brand { display: flex; align-items: center; gap: 16px; margin: 0 0 64px; color: var(--ll-ink); font: 500 40px/1 var(--ll-font-serif); }
    .og-brand img { width: 56px; height: 56px; }
  ` });
  await page.evaluate(() => {
    const brand = document.createElement("div");
    brand.className = "og-brand";
    brand.innerHTML = '<img src="/logo-mark.svg" alt=""><span>Lakehouse Lab</span>';
    document.querySelector(".carta-hero-copy")?.prepend(brand);
    window.scrollTo(0, 0);
  });
  await page.waitForTimeout(800);
  await page.screenshot({ path: ogFile.pathname, clip: { x: 0, y: 0, width: 1734, height: 907 } });
  console.log("public/og-public.png");
  await context.close();
}

await browser.close();
