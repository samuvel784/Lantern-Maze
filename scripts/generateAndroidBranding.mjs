import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const res = path.join(root, 'android', 'app', 'src', 'main', 'res');
const BG = '#0e1014';

const source = fs.readFileSync(path.join(root, 'public', 'icon.svg'), 'utf8');
const inner = source.slice(source.indexOf('>') + 1, source.lastIndexOf('</svg>'));
const symbol = inner.replace(/<rect[^>]*fill="#0e1014"[^>]*\/>/, '');
const fullIcon = `<rect width="512" height="512" rx="96" fill="${BG}"/>${symbol}`;

function svg(innerMarkup, width = 512, height = 512) {
  return Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${innerMarkup}</svg>`,
  );
}

const foregroundSvg = svg(
  `<g transform="translate(256 256) scale(0.66) translate(-256 -256)">${symbol}</g>`,
);
const squareIconSvg = svg(fullIcon);
const roundIconSvg = svg(
  `<circle cx="256" cy="256" r="256" fill="${BG}"/><g transform="translate(256 256) scale(0.86) translate(-256 -256)">${symbol}</g>`,
);

const densities = {
  ldpi: 0.75,
  mdpi: 1,
  hdpi: 1.5,
  xhdpi: 2,
  xxhdpi: 3,
  xxxhdpi: 4,
};

async function render(svgBuffer, outPath, size) {
  await sharp(svgBuffer).resize(size, size).png().toFile(outPath);
}

for (const [density, scale] of Object.entries(densities)) {
  const dir = path.join(res, `mipmap-${density}`);
  await render(foregroundSvg, path.join(dir, 'ic_launcher_foreground.png'), Math.round(108 * scale));
  await render(squareIconSvg, path.join(dir, 'ic_launcher.png'), Math.round(48 * scale));
  await render(roundIconSvg, path.join(dir, 'ic_launcher_round.png'), Math.round(48 * scale));
  const bgPng = path.join(dir, 'ic_launcher_background.png');
  if (fs.existsSync(bgPng)) fs.unlinkSync(bgPng);
}

const splashDirs = fs
  .readdirSync(res, { withFileTypes: true })
  .filter((entry) => entry.isDirectory() && fs.existsSync(path.join(res, entry.name, 'splash.png')))
  .map((entry) => entry.name);

for (const dir of splashDirs) {
  const file = path.join(res, dir, 'splash.png');
  const { width, height } = await sharp(file).metadata();
  if (!width || !height) throw new Error(`Could not read dimensions for ${file}`);
  const size = Math.round(Math.min(width, height) * 0.34);
  const x = Math.round((width - size) / 2);
  const y = Math.round((height - size) / 2);
  const splashSvg = svg(
    `<rect width="${width}" height="${height}" fill="${BG}"/><g transform="translate(${x} ${y}) scale(${size / 512})">${fullIcon}</g>`,
    width,
    height,
  );
  await sharp(splashSvg).png().toFile(file);
}

console.log(`Generated launcher icons for ${Object.keys(densities).length} densities and ${splashDirs.length} splash screens.`);
