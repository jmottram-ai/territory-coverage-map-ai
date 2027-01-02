import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { handleRequest } from "../src/api.js";

const root = fileURLToPath(new URL("../public/", import.meta.url));
const chrome = [process.env.CHROME_PATH, "/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser"].find((p) => p && existsSync(p));
let playwright = null;
try { playwright = await import("playwright-core"); } catch { /* optional browser test dependency */ }

test("account metrics use two columns only below 360px", async () => {
  const css = await readFile(join(root, "styles.css"), "utf8");
  assert.match(css, /@media \(max-width:359px\)\{\s*#panel \.pmetrics\{grid-template-columns:repeat\(2,minmax\(0,1fr\)\)\}/);
  assert.match(css, /^\.pmetrics\{display:grid;grid-template-columns:repeat\(3,1fr\);gap:7px\}$/m);
});

test("browser: narrow phones fit account metrics and keep navigation usable", async (t) => {
  if (!chrome || !playwright) return t.skip("Chrome or playwright-core is not installed");
  const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".webmanifest": "application/manifest+json" };
  const env = {
    ASSETS: {
      fetch: async (request) => {
        try {
          const path = decodeURIComponent(new URL(request.url).pathname);
          const file = normalize(join(root, path === "/" ? "index.html" : path.slice(1)));
          if (!file.startsWith(root)) return new Response(null, { status: 404 });
          return new Response(await readFile(file), { headers: { "content-type": types[extname(file)] || "application/octet-stream" } });
        } catch { return new Response(null, { status: 404 }); }
      },
    },
  };
  const server = createServer(async (req, res) => {
    try {
      const port = server.address().port;
      const response = await handleRequest(new Request("http://localhost:" + port + req.url), env);
      res.writeHead(response.status, Object.fromEntries(response.headers));
      res.end(Buffer.from(await response.arrayBuffer()));
    } catch {
      res.writeHead(500);
      res.end();
    }
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const base = "http://localhost:" + server.address().port;
  let browser;
  try {
    browser = await playwright.chromium.launch({ executablePath: chrome, args: ["--no-sandbox", "--disable-gpu"] });
    for (const width of [320, 340, 359, 360, 390, 1440]) {
      const context = await browser.newContext({ viewport: { width, height: 844 }, isMobile: width < 700, hasTouch: width < 700, reducedMotion: "reduce" });
      try {
        const page = await context.newPage();
        await page.route("**/*", (route) => route.request().url().startsWith(base) ? route.continue() : route.abort());
        await page.goto(base + "/", { waitUntil: "networkidle" });
        await page.waitForSelector("#panel .pmetrics .m");
        const d = await page.evaluate(() => {
          const rect = (e) => { const r = e.getBoundingClientRect(); return { left: r.left, right: r.right, width: r.width, height: r.height }; };
          const panel = document.querySelector("#panel");
          const grid = panel.querySelector(".pmetrics");
          return {
            scroll: document.documentElement.scrollWidth,
            layout: window.innerWidth,
            columns: getComputedStyle(grid).gridTemplateColumns.split(" ").length,
            panel: rect(panel),
            metrics: [...grid.children].map((e) => ({
              ...rect(e), text: e.textContent.trim(),
              fonts: [...e.querySelectorAll(".l,.v,.hint-inline")].map((x) => parseFloat(getComputedStyle(x).fontSize)),
              fits: [...e.querySelectorAll(".l,.v,.hint-inline")].every((x) => {
                const a = x.getBoundingClientRect(), b = e.getBoundingClientRect();
                return a.left >= b.left - 0.5 && a.right <= b.right + 0.5 && x.scrollWidth <= x.clientWidth + 1;
              }),
            })),
            nav: [...document.querySelectorAll(".tab-btn,.suite-item")].map((e) => ({
              ...rect(e), text: e.textContent.trim(), font: parseFloat(getComputedStyle(e).fontSize),
            })),
          };
        });
        const info = width + "px " + JSON.stringify(d);
        assert.ok(d.scroll <= width + 1, info);
        assert.equal(d.columns, width < 360 ? 2 : 3, info);
        assert.equal(d.metrics.length, 6);
        for (const m of d.metrics) {
          if (width < 360) {
            assert.ok(m.left >= d.panel.left - 0.5 && m.right <= d.panel.right + 0.5, info);
            assert.ok(m.fits, info);
            assert.ok(m.width >= 44 && m.height >= 44, info);
            for (const f of m.fonts) assert.ok(f >= 11, info);
          }
        }
        for (const n of d.nav) {
          assert.ok(n.font >= 11, info);
          if (width < 700) {
            assert.ok(n.width >= 44 && n.height >= 44, info);
            assert.ok(n.left >= -0.5 && n.right <= width + 0.5, info);
          }
        }
      } finally { await context.close(); }
    }
  } finally {
    await browser?.close();
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
});
