// Gera os PNGs da marca a partir dos SVGs em assets/brand (usa o Chromium do Playwright).
// Uso: node scripts/render-brand.mjs
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const BRAND = join(ROOT, 'assets', 'brand');
const OUT = join(BRAND, 'png');
mkdirSync(OUT, { recursive: true });

const icon = readFileSync(join(BRAND, 'capivatex-icon.svg'), 'utf8');
const wordmark = readFileSync(join(BRAND, 'capivatex-wordmark.svg'), 'utf8').replace(
  /<image [^>]*\/>/,
  `<image href="data:image/svg+xml;base64,${Buffer.from(icon).toString('base64')}" x="10" y="10" width="200" height="200"/>`,
);

/** `padding`: fração da tela deixada como margem (ícone "maskable" precisa de zona segura). */
function page(svg, size, { background = 'transparent', padding = 0 } = {}) {
  const pad = Math.round(size * padding);
  return `<html><body style="margin:0;background:${background};width:${size}px;height:${size}px;display:grid;place-items:center">
  <div style="width:${size - pad * 2}px;height:${size - pad * 2}px">${svg.replace('<svg ', '<svg width="100%" height="100%" ')}</div></body></html>`;
}

const browser = await chromium.launch();
const ctx = await browser.newContext({ deviceScaleFactor: 1 });
const p = await ctx.newPage();

async function shot(name, svg, size, opts, clipWidth) {
  await p.setViewportSize({ width: clipWidth ?? size, height: size });
  await p.setContent(page(svg, size, opts));
  await p.waitForTimeout(100);
  writeFileSync(join(OUT, name), await p.screenshot({ omitBackground: true }));
}

await shot('icon-1024.png', icon, 1024);
await shot('icon-512.png', icon, 512);
await shot('icon-192.png', icon, 192);
await shot('apple-touch-icon.png', icon, 180, { background: '#020605', padding: 0.04 });
// Maskable: fundo cheio e o desenho dentro dos 80% centrais.
await shot('maskable-512.png', icon, 512, { background: '#020605', padding: 0.12 });
await p.setViewportSize({ width: 900, height: 220 });
await p.setContent(
  `<html><body style="margin:0;background:#020605"><div style="width:900px;height:220px">${wordmark.replace('<svg ', '<svg width="100%" height="100%" ')}</div></body></html>`,
);
await p.waitForTimeout(150);
writeFileSync(join(OUT, 'wordmark.png'), await p.screenshot());
await browser.close();
console.log('PNGs em', OUT);
