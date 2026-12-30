// Rebuilds the brand assets from the app repo, so site and app cannot drift:
// logo, icons, favicon, share image, artwork, sound covers and app screens.
//
//   NODE_PATH=<folder with playwright>/node_modules node scripts/brand.mjs ../rolify-react
//
// Needs Playwright's Chromium and ImageMagick (`convert`). Generator only.
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { waveLeft, waveLine } from "../js/wave.js";

const { chromium } = createRequire(import.meta.url)("playwright");
const APP = path.resolve(process.argv[2] ?? "../rolify-react");
const ROOT = path.resolve(import.meta.dirname, "..");
const ASSETS = path.join(ROOT, "assets");
const GREEN = "#1db954";
const DARK = "#121212";
const tmp = mkdtempSync(path.join(tmpdir(), "rolify-brand-"));

// ---- pictures -------------------------------------------------------------
const webp = (from, to, size, quality) =>
  execFileSync("convert", [path.join(APP, from), "-resize", size, "-strip", "-quality", String(quality), path.join(ASSETS, to)]);

for (const name of ["camp", "dragon", "ritual", "storm", "tavern", "battle"]) {
  webp(`tools/store-graphics/art/${name}.jpg`, `art/${name}.webp`, "1400x", 78);
}
for (const name of ["ancient-ruins", "fire-crackling", "generic-dungeon", "rain"]) {
  webp(`assets/onboarding/images/${name}.jpg`, `art/${name}.webp`, "600x", 80);
}
for (const name of ["library", "playing"]) {
  webp(`tools/store-graphics/captures/${name}.jpg`, `screens/${name}.webp`, "720x", 84);
}

// ---- logo (geometry of tools/brand/build-icons.js in the app) ---------------
const LAYERS = [[67, 0.26], [54, 0.45], [41, 1]];
const layers = LAYERS.map(([x, o]) => `<path d="${waveLeft(100, x)}" fill="${GREEN}" fill-opacity="${o}"/>`).join("");
const SILHOUETTE =
  "M16 0L54 0C80 10 80 38 58 50C44 58 44 66 54 76C62 84 67 92 69 100L16 100A16 16 0 0 1 0 84L0 16A16 16 0 0 1 16 0Z";
const svg = (body) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">${body}</svg>`;
const square = svg(`<rect width="100" height="100" fill="${DARK}"/>${layers}`);
const mark = svg(
  `<clipPath id="r"><rect width="100" height="100" rx="22.5"/></clipPath><g clip-path="url(#r)"><rect width="100" height="100" fill="${DARK}"/>${layers}</g>`,
);
// Three layers turn to mud at tab size: the favicon is the silhouette.
const small = svg(
  `<rect width="100" height="100" rx="22.5" fill="${DARK}"/><g transform="translate(19 14) scale(.72)"><path d="${SILHOUETTE}" fill="${GREEN}"/></g>`,
);
writeFileSync(path.join(ASSETS, "logo.svg"), mark);
writeFileSync(path.join(ASSETS, "favicon.svg"), small);

// ---- share image: green, then artwork cut by the wave -----------------------
const W = 1200;
const H = 630;
const data = (file, type) => `data:${type};base64,${readFileSync(file).toString("base64")}`;
const art = (name) => data(path.join(APP, `tools/store-graphics/art/${name}.jpg`), "image/jpeg");
const edges = [W * 0.42, W * 0.6, W * 0.78];
const bands = [null, "camp", "dragon", "ritual"];
let body = "";
for (let i = 3; i >= 0; i -= 1) {
  const left = i ? edges[i - 1] - H * 0.1 : 0;
  const right = i < 3 ? edges[i] + H * 0.26 : W;
  const size = Math.max(H, right - left);
  const x = (left + right - size) / 2 + (bands[i] === "dragon" ? H * 0.08 : 0);
  const fill = bands[i]
    ? `<image href="${art(bands[i])}" x="${x}" y="${(H - size) / 2}" width="${size}" height="${size}"/>`
    : `<rect width="${W}" height="${H}" fill="${GREEN}"/>`;
  body += i < 3
    ? `<clipPath id="b${i}"><path d="${waveLeft(H, edges[i])}"/></clipPath><g clip-path="url(#b${i})">${fill}</g>` +
      `<path d="${waveLine(H, edges[i])}" fill="none" stroke="${DARK}" stroke-width="5"/>`
    : fill;
}
const share = `<style>@font-face{font-family:F;src:url(${data(path.join(ASSETS, "fonts/figtree.woff2"), "font/woff2")});font-weight:300 900}
body{font-family:F;color:${DARK};letter-spacing:-.035em}svg{position:absolute}h1,p{position:absolute;left:64px;margin:0;line-height:1}
h1{top:176px;font-size:136px;font-weight:900}p{top:334px;font-size:48px;font-weight:700;letter-spacing:-.02em}</style>
<svg width="${W}" height="${H}">${body}</svg><h1>Rolify</h1><p>Your tabletop<br>soundtrack</p>`;

const browser = await chromium.launch();
async function shoot(html, width, height, file) {
  const page = await browser.newPage({ viewport: { width, height } });
  await page.setContent(`<style>*{margin:0}body>svg{display:block}</style>${html}`);
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot(file.endsWith(".jpg") ? { path: file, type: "jpeg", quality: 88 } : { path: file, omitBackground: true });
  await page.close();
}
await shoot(square, 192, 192, path.join(ASSETS, "icon-192.png"));
await shoot(share, W, H, path.join(ASSETS, "og-image.jpg"));
const sizes = [16, 32, 48].map((size) => [size, path.join(tmp, `${size}.png`)]);
for (const [size, file] of sizes) await shoot(small, size, size, file);
await browser.close();
execFileSync("convert", [...sizes.map(([, file]) => file), path.join(ROOT, "favicon.ico")]);
rmSync(tmp, { recursive: true });
