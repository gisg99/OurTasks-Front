/**
 * Genera public/world/manifest.json escaneando los assets del mundo.
 *
 *   npm run manifest
 *
 * Para cada pieza del personaje calcula su tamaño de lienzo y el bounding-box
 * del contenido (alfa) — eso lo usa el compositor del front para alinear las
 * capas del paper-doll (cada pieza vino en un lienzo distinto). La decoración
 * ya viene recortada, así que solo se registra su id y tamaño.
 *
 * Reejecuta este script cada vez que agregues o quites PNGs en public/world.
 */

const fs = require('fs');
const path = require('path');
const { PNG } = require('pngjs');

const ROOT = path.join(__dirname, '..', 'public', 'world');
const SLOTS = ['body', 'face', 'hair', 'clothes', 'shoes'];
const ALPHA = 40;

// Slots cuyas piezas grises pueden teñirse con un color elegido en el front.
const TINT_SLOTS = new Set(['hair', 'clothes', 'shoes']);
// Piezas grises que, aun así, NO deben teñirse (look fijo): p.ej. clothes_03 es
// una camisa blanca formal y recolorearla no se ve bien.
const TINT_EXCLUDE = new Set(['clothes_03']);
// Umbral: una pieza es "gris/teñible" si <3% de sus píxeles tienen color.
const SAT = 25;
const COLOR_FRAC = 0.03;

function pngInfo(file) {
  const png = PNG.sync.read(fs.readFileSync(file));
  const { width: w, height: h, data } = png;
  let minx = w, miny = h, maxx = 0, maxy = 0, found = false;
  let opaque = 0, colored = 0;
  for (let y = 0; y < h; y += 2) {
    for (let x = 0; x < w; x += 2) {
      const i = (y * w + x) * 4;
      if (data[i + 3] > ALPHA) {
        found = true;
        if (x < minx) minx = x; if (x > maxx) maxx = x;
        if (y < miny) miny = y; if (y > maxy) maxy = y;
        opaque++;
        const r = data[i], g = data[i + 1], b = data[i + 2];
        const L = (r + g + b) / 3;
        if (Math.max(Math.abs(r - L), Math.abs(g - L), Math.abs(b - L)) > SAT) colored++;
      }
    }
  }
  const gray = found && opaque > 0 && colored / opaque < COLOR_FRAC;
  if (!found) return { w, h, bbox: [0, 0, w, h], gray: false };
  return { w, h, bbox: [minx, miny, maxx - minx + 1, maxy - miny + 1], gray };
}

function listPng(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter((f) => /\.png$/i.test(f)).sort();
}

const manifest = { generatedAt: new Date().toISOString(), characters: {}, decor: [] };

for (const slot of SLOTS) {
  const dir = path.join(ROOT, 'characters', slot);
  manifest.characters[slot] = listPng(dir).map((f) => {
    const id = f.replace(/\.png$/i, '');
    const info = pngInfo(path.join(dir, f));
    const tintable = TINT_SLOTS.has(slot) && info.gray && !TINT_EXCLUDE.has(id);
    return { id, w: info.w, h: info.h, bbox: info.bbox, tintable };
  });
}

for (const f of listPng(path.join(ROOT, 'decor'))) {
  const id = f.replace(/\.png$/i, '');
  const info = pngInfo(path.join(ROOT, 'decor', f));
  manifest.decor.push({ id, w: info.w, h: info.h });
}

fs.writeFileSync(path.join(ROOT, 'manifest.json'), JSON.stringify(manifest, null, 2));
const n = Object.values(manifest.characters).reduce((a, s) => a + s.length, 0);
console.log(`manifest.json: ${n} piezas de personaje, ${manifest.decor.length} de decoración`);
