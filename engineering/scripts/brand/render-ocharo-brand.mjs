// Exports the Ocharo artwork from the SVG masters in product/brand/masters/: the product icons and each app's splash
// wordmarks as self-contained SVGs with their theme's fill written in, each app's favicon.svg as the master's copy, and
// every raster (favicon PNG fallbacks, iOS touch icon, review sheet) rendered in Playwright Chromium at its pixel size.
// Usage: node render-ocharo-brand.mjs <repo> <out-root>; each file lands at <out-root>/<its repository path>.
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

const [repo, outRoot] = process.argv.slice(2);
if (!repo || !outRoot) {
  console.error('Usage: node render-ocharo-brand.mjs <repo> <out-root>');
  process.exit(2);
}

const code = 'engineering/codebase';
const { chromium } = createRequire(join(repo, code, 'ocharo-catalogue.frontend-services/apps/web/package.json'))(
  '@playwright/test',
);
const masters = {
  symbol: 'product/brand/masters/ocharo-symbol.svg',
  wordmark: 'product/brand/masters/ocharo-wordmark.svg',
  favicon: 'product/brand/masters/favicon.svg',
};
const read = (master) => readFileSync(join(repo, masters[master]), 'utf8');

// The apps that link the artwork; `splash` apps also draw the wordmark on the first-load splash.
const apps = [
  { web: `${code}/ocharo-events.frontend-services/apps/web`, splash: true },
  { web: `${code}/ocharo-brand.frontend-services/apps/web`, splash: true },
  { web: `${code}/ocharo-catalogue.frontend-services/apps/web`, splash: true },
  { web: `${code}/brand-workspace.frontend-services/apps/web`, splash: false },
];

// Ocharo Marketing, the sibling repository: its two private apps draw the same favicon, touch icon and splash
// wordmarks (at public/ root), and the Blog header draws the ink wordmark. Paths are relative to this repository, so
// with an out-root they land in a sibling `ocharo-marketing/` beside it.
const marketing = '../ocharo-marketing/engineering/codebase/ocharo-marketing.frontend-services/apps';
const marketingApps = [`${marketing}/web`, `${marketing}/editorial`];

// Ink on the light canvas, reverse (white) on the dark one.
const fills = { light: '#20211E', dark: '#FFFFFF' };
const themed = (master, theme) => {
  const svg = read(master)
    .replace(/<style>[^<]*<\/style>/, '')
    .replace(/class="ink"/g, `fill="${fills[theme]}"`);
  if (/<style|class=|var\(|<script|href=/.test(svg)) throw new Error(`${master} (${theme}) is not self-contained`);
  return svg;
};

const svgs = [
  { file: 'product/brand/icons/short-colored-light.svg', svg: themed('symbol', 'light') },
  { file: 'product/brand/icons/short-colored-dark.svg', svg: themed('symbol', 'dark') },
  { file: 'product/brand/icons/full-colored-light.svg', svg: themed('wordmark', 'light') },
  { file: 'product/brand/icons/full-colored-dark.svg', svg: themed('wordmark', 'dark') },
  ...apps.flatMap(({ web, splash }) => [
    { file: `${web}/public/favicon.svg`, svg: read('favicon') },
    ...(splash
      ? [
          { file: `${web}/public/brand/ocharo-wordmark-ink.svg`, svg: themed('wordmark', 'light') },
          { file: `${web}/public/brand/ocharo-wordmark-reverse.svg`, svg: themed('wordmark', 'dark') },
        ]
      : []),
  ]),
  ...marketingApps.flatMap((web) => [
    { file: `${web}/public/favicon.svg`, svg: read('favicon') },
    { file: `${web}/public/ocharo-wordmark-ink.svg`, svg: themed('wordmark', 'light') },
    { file: `${web}/public/ocharo-wordmark-reverse.svg`, svg: themed('wordmark', 'dark') },
  ]),
  { file: `${marketing}/blog/public/assets/och-logo.svg`, svg: themed('wordmark', 'light') },
];

const inline = (master, width, height, ink, at = [0, 0]) =>
  `<div style="position:absolute;left:${at[0]}px;top:${at[1]}px;--ocharo-ink:${ink}">` +
  read(master).replace('<svg ', `<svg width="${width}" height="${height}" `) +
  '</div>';
// As a browser tab draws a favicon: the file's own prefers-color-scheme block picks the fill.
const image = (master, size) =>
  `<img src="data:image/svg+xml;base64,${Buffer.from(read(master)).toString('base64')}" ` +
  `width="${size}" height="${size}" style="position:absolute;left:0;top:0">`;
const tile = (colour, width, height, top = 0) =>
  `<div style="position:absolute;left:0;top:${top}px;width:${width}px;height:${height}px;background:${colour}"></div>`;

// The review: the wordmark 40 px high and the symbol at 16, 20, 24 and 32 px, on the light and dark canvases.
const reviewRow = (surface, ink, top) =>
  tile(surface, 360, 64, top) +
  inline('wordmark', 106, 40, ink, [16, top + 12]) +
  [[16, 160, 24], [20, 200, 22], [24, 244, 20], [32, 292, 16]]
    .map(([size, x, y]) => inline('symbol', size, size, ink, [x, top + y]))
    .join('');

const rasters = [
  ...apps.flatMap(({ web }) => [
    { file: `${web}/public/favicon.png`, size: [32, 32], scheme: 'light', html: image('favicon', 32) },
    { file: `${web}/public/favicon-dark.png`, size: [32, 32], scheme: 'dark', html: image('favicon', 32) },
    {
      file: `${web}/public/apple-touch-icon.png`,
      size: [180, 180],
      opaque: true,
      html: tile('#20211E', 180, 180) + inline('symbol', 144, 144, '#FFFFFF', [18, 18]),
    },
  ]),
  // Marketing's private apps keep their 64 px favicon fallbacks.
  ...marketingApps.flatMap((web) => [
    { file: `${web}/public/favicon.png`, size: [64, 64], scheme: 'light', html: image('favicon', 64) },
    { file: `${web}/public/favicon-dark.png`, size: [64, 64], scheme: 'dark', html: image('favicon', 64) },
    {
      file: `${web}/public/apple-touch-icon.png`,
      size: [180, 180],
      opaque: true,
      html: tile('#20211E', 180, 180) + inline('symbol', 144, 144, '#FFFFFF', [18, 18]),
    },
  ]),
  {
    file: 'product/brand/review/ocharo-review.png',
    size: [360, 128],
    opaque: true,
    html: reviewRow('#F5F1EA', '#20211E', 0) + reviewRow('#062A35', '#FFFFFF', 64),
  },
];

for (const { file, svg } of svgs) {
  const out = join(outRoot, file);
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, svg);
  console.log(`${file}\tsvg\t${statSync(out).size} bytes`);
}

const browser = await chromium.launch();
try {
  for (const { file, size: [width, height], scheme = 'light', opaque = false, html } of rasters) {
    const out = join(outRoot, file);
    mkdirSync(dirname(out), { recursive: true });
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1, colorScheme: scheme });
    await page.setContent(
      '<!doctype html><html><head><style>svg{display:block}</style></head>' +
        `<body style="margin:0;background:transparent">${html}</body></html>`,
    );
    await page.screenshot({ path: out, omitBackground: !opaque, clip: { x: 0, y: 0, width, height } });
    await page.close();
    console.log(`${file}\t${width}x${height}\t${statSync(out).size} bytes`);
  }
} finally {
  await browser.close();
}
