/** Render ShopFlow PWA icons (192 & 512 px) from the LogoMark SVG. */
import sharp from "sharp";
import { mkdir } from "fs/promises";

const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" fill="none">
  <rect width="48" height="48" rx="13" fill="#0d5c3f"/>
  <path d="M9 17.5 L12 9 H36 L39 17.5 Z" fill="#f1a33c"/>
  <path d="M9 17.5h30v2.2a3.8 3.8 0 0 1-7.6 0 3.8 3.8 0 0 1-7.6 0 3.8 3.8 0 0 1-7.6 0 3.8 3.8 0 0 1-7.2 0Z" fill="#fff" opacity="0.92"/>
  <path d="M12 24v9.5A5.5 5.5 0 0 0 17.5 39h13a5.5 5.5 0 0 0 5.5-5.5V24" stroke="#fff" strokeWidth="3.2" strokeLinecap="round" fill="none"/>
  <path d="M20 39v-6.4a4 4 0 0 1 8 0V39" stroke="#f1a33c" strokeWidth="3" strokeLinecap="round" fill="none"/>
</svg>`;

await mkdir("public/demo/icons", { recursive: true });
for (const size of [192, 512]) {
  await sharp(Buffer.from(svg))
    .resize(size, size)
    .png()
    .toFile(`public/demo/icons/icon-${size}.png`);
  console.log(`icon-${size}.png written`);
}
