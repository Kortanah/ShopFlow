// Generates PWA icons (any + maskable + apple-touch) from the ShopFlow brand artwork.
// Run: node scripts/gen-pwa-icons.js
const sharp = require("sharp");
const fs = require("fs");
const path = require("path");

const OUT = path.join(__dirname, "..", "public", "icons");
fs.mkdirSync(OUT, { recursive: true });

// Brand artwork: deep-green background + marigold shop awning (same design as the favicon).
function iconSvg({ size, artRatio, rounded }) {
  const art = 32 * artRatio * (512 / 32); // artwork box in px
  const offset = (size - art) / 2;
  const radius = rounded ? Math.round(size * 0.18) : 0;
  // artwork drawn in a 32x32 coordinate system, scaled up and centered
  const scale = art / 32;
  return `<?xml version="1.0" encoding="utf-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}">
  <rect width="${size}" height="${size}" rx="${radius}" fill="#0d5c3f"/>
  <g transform="translate(${offset} ${offset}) scale(${scale})">
    <path d="M4.5 11h23l-2.3-5.8A1.6 1.6 0 0 0 23.7 4H8.3a1.6 1.6 0 0 0-1.5 1.2L4.5 11zm1.2 2.2v8.4A3.4 3.4 0 0 0 9.1 25h13.8a3.4 3.4 0 0 0 3.4-3.4v-8.4"
      stroke="#f1a33c" stroke-width="2.4" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M9 25v2.6c0 .8.6 1.4 1.4 1.4h11.2c.8 0 1.4-.6 1.4-1.4V25" stroke="#f1a33c" stroke-width="2.4" fill="none" stroke-linecap="round"/>
  </g>
</svg>`;
}

const jobs = [
  { file: "icon-192.png", size: 192, artRatio: 0.66, rounded: false },
  { file: "icon-512.png", size: 512, artRatio: 0.66, rounded: false },
  { file: "maskable-512.png", size: 512, artRatio: 0.56, rounded: false }, // smaller art: safe-zone for circular masks
  { file: "apple-touch-icon.png", size: 180, artRatio: 0.66, rounded: false }, // iOS adds its own rounding
];

(async () => {
  for (const j of jobs) {
    const img = sharp(Buffer.from(iconSvg(j))).png({ compressionLevel: 9 });
    const info = await img.toFile(path.join(OUT, j.file));
    console.log(`${j.file}: ${info.width}x${info.height}, ${Math.round(info.size / 1024)}KB`);
  }
})();
