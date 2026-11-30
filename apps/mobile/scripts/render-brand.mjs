import { readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { Resvg } from "@resvg/resvg-js";
import sharp from "sharp";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const brandDir = resolve(root, "assets/brand");
const imageDir = resolve(root, "assets/images");
const publicDir = resolve(root, "public");
const fontFile = resolve(brandDir, "Nunito-Bold.ttf");
const navy = "#14213D";

const markSvg = await readFile(resolve(brandDir, "mark.svg"), "utf8");
const iconSvg = await readFile(resolve(brandDir, "icon.svg"), "utf8");
const wordmarkLight = await readFile(resolve(brandDir, "logo-wordmark-light.svg"), "utf8");
const wordmarkDark = await readFile(resolve(brandDir, "logo-wordmark-dark.svg"), "utf8");

function pathById(svg, id) {
  const pattern = new RegExp(`id="${id}"[^>]*d="([^"]+)"`);
  const match = svg.match(pattern);
  if (!match) throw new Error(`Missing #${id} in mark.svg`);
  return match[1];
}

const pinPath = pathById(markSvg, "pin");
const sparkPath = pathById(markSvg, "spark");

// The pin is 65% of the mark. Scale the mark so that pin sits inside the
// adaptive-icon safe zone (about 66% of the 1024 canvas) with a little room.
const foregroundScale = (1024 * 0.6) / (200 * 0.65);
const foregroundOffset = (1024 - foregroundScale * 200) / 2;

function placedMark({ pinFill, spark }) {
  return `<g transform="translate(${foregroundOffset} ${foregroundOffset}) scale(${foregroundScale})"><path fill="${pinFill}" d="${pinPath}"/>${spark}</g>`;
}

const foregroundSvg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
  ${placedMark({ pinFill: "#FF6B4A", spark: `<path fill="#FFFFFF" d="${sparkPath}"/>` })}
</svg>`;

const monochromeSvg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
  <defs>
    <mask id="spark" maskUnits="userSpaceOnUse" x="0" y="0" width="200" height="200">
      <rect width="200" height="200" fill="#FFFFFF"/>
      <path fill="#000000" d="${sparkPath}"/>
    </mask>
  </defs>
  <g transform="translate(${foregroundOffset} ${foregroundOffset}) scale(${foregroundScale})">
    <path fill="#FFFFFF" d="${pinPath}" mask="url(#spark)"/>
  </g>
</svg>`;

function renderSvg(svg, width) {
  const resvg = new Resvg(svg, {
    fitTo: { mode: "width", value: width },
    font: {
      fontFiles: [fontFile],
      loadSystemFonts: false,
      defaultFontFamily: "Nunito",
    },
  });
  return Buffer.from(resvg.render().asPng());
}

async function writePng(file, png, { background } = {}) {
  let image = sharp(png);
  if (background) image = image.flatten({ background }).removeAlpha();
  await image.png({ compressionLevel: 9 }).toFile(file);
}

function ico(images) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(images.length, 4);
  let offset = 6 + images.length * 16;
  const entries = images.map(({ size, png }) => {
    const entry = Buffer.alloc(16);
    entry.writeUInt8(size >= 256 ? 0 : size, 0);
    entry.writeUInt8(size >= 256 ? 0 : size, 1);
    entry.writeUInt16LE(1, 4);
    entry.writeUInt16LE(32, 6);
    entry.writeUInt32LE(png.length, 8);
    entry.writeUInt32LE(offset, 12);
    offset += png.length;
    return entry;
  });
  return Buffer.concat([header, ...entries, ...images.map((image) => image.png)]);
}

const icon1024 = renderSvg(iconSvg, 1024);
await writePng(resolve(imageDir, "icon.png"), icon1024, { background: navy });

for (const size of [16, 32, 48, 180, 192, 512]) {
  const png = renderSvg(iconSvg, size);
  const flat = await sharp(png).flatten({ background: navy }).removeAlpha().png({ compressionLevel: 9 }).toBuffer();
  if (size === 16) await writeFile(resolve(publicDir, "favicon-16.png"), flat);
  if (size === 32) {
    await writeFile(resolve(publicDir, "favicon-32.png"), flat);
    await writeFile(resolve(imageDir, "favicon.png"), flat);
  }
  if (size === 180) await writeFile(resolve(publicDir, "apple-touch-icon.png"), flat);
  if (size === 192) {
    await writeFile(resolve(publicDir, "icon-192.png"), flat);
    await writeFile(resolve(publicDir, "icon-maskable-192.png"), flat);
  }
  if (size === 512) {
    await writeFile(resolve(publicDir, "icon-512.png"), flat);
    await writeFile(resolve(publicDir, "icon-maskable-512.png"), flat);
  }
}

const icoImages = await Promise.all([16, 32, 48].map(async (size) => {
  const name = size === 48 ? null : `favicon-${size}.png`;
  const png = name
    ? await readFile(resolve(publicDir, name))
    : await sharp(renderSvg(iconSvg, 48)).flatten({ background: navy }).removeAlpha().png().toBuffer();
  return { size, png };
}));
await writeFile(resolve(publicDir, "favicon.ico"), ico(icoImages));

await writePng(resolve(imageDir, "splash-icon.png"), renderSvg(markSvg, 1024));
await writePng(resolve(imageDir, "android-icon-foreground.png"), renderSvg(foregroundSvg, 1024));
await writePng(resolve(imageDir, "android-icon-monochrome.png"), renderSvg(monochromeSvg, 1024));
await writePng(resolve(brandDir, "logo-wordmark-light.png"), renderSvg(wordmarkLight, 1368));
await writePng(resolve(brandDir, "logo-wordmark-dark.png"), renderSvg(wordmarkDark, 1368));

console.log("Rendered Happengo brand PNGs.");
