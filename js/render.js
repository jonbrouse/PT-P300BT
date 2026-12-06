// Turns a label description into a 1-bit bitmap the printer understands.
import { MM_PER_DOT, printableDots } from './protocol.js';

const GENERIC = new Set(['serif', 'sans-serif', 'monospace', 'cursive', 'fantasy', 'system-ui']);
const mmToDots = (mm) => Math.round((Number(mm) || 0) / MM_PER_DOT);

function cssFont(o, px) {
  const fam = GENERIC.has(o.font) ? o.font : `"${o.font.replace(/"/g, '')}", sans-serif`;
  return `${o.italic ? 'italic ' : ''}${o.bold ? 'bold ' : ''}${px}px ${fam}`;
}

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.ceil(w));
  c.height = Math.max(1, Math.ceil(h));
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.fillStyle = '#000';
  return { c, ctx };
}

// Grey canvas -> bits (1 = black). Optional Floyd–Steinberg dithering.
function toBits(ctx, w, h, { threshold = 128, dither = false, invert = false } = {}) {
  const px = ctx.getImageData(0, 0, w, h).data;
  const lum = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const a = px[i * 4 + 3] / 255; // transparent pixels count as white
    const g = 0.299 * px[i * 4] + 0.587 * px[i * 4 + 1] + 0.114 * px[i * 4 + 2];
    lum[i] = invert ? 255 - (g * a + 255 * (1 - a)) : g * a + 255 * (1 - a);
  }
  const bits = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const black = lum[i] < threshold;
      bits[i] = black ? 1 : 0;
      if (dither) {
        const err = lum[i] - (black ? 0 : 255);
        if (x + 1 < w) lum[i + 1] += (err * 7) / 16;
        if (y + 1 < h) {
          if (x > 0) lum[i + w - 1] += (err * 3) / 16;
          lum[i + w] += (err * 5) / 16;
          if (x + 1 < w) lum[i + w + 1] += err / 16;
        }
      }
    }
  }
  return bits;
}

// --- text -----------------------------------------------------------------
function measureLines(ctx, lines) {
  let asc = 0, desc = 0, width = 0;
  const widths = [];
  for (const l of lines) {
    const m = ctx.measureText(l || ' ');
    asc = Math.max(asc, m.actualBoundingBoxAscent);
    desc = Math.max(desc, m.actualBoundingBoxDescent);
    const w = Math.max(m.width, m.actualBoundingBoxLeft + m.actualBoundingBoxRight);
    widths.push(w);
    width = Math.max(width, w);
  }
  if (asc + desc === 0) {
    // Whitespace-only text: fall back to the font's own box.
    const m = ctx.measureText('Hg');
    asc = m.actualBoundingBoxAscent;
    desc = m.actualBoundingBoxDescent;
  }
  return { asc, desc, width, widths };
}

function blockMetrics(ctx, o, lines, px) {
  ctx.font = cssFont(o, px);
  const m = measureLines(ctx, lines);
  const pitch = (m.asc + m.desc) * o.lineSpacing;
  return { ...m, px, pitch, height: pitch * (lines.length - 1) + m.asc + m.desc };
}

// Returns the text rendered to a canvas exactly `avail` dots tall (or null).
function renderText(o, avail) {
  const lines = o.text.replace(/\r/g, '').split('\n');
  if (!o.text.trim()) return null;
  const probe = canvas(1, 1).ctx;

  let px;
  if (o.fontSize === 'auto' || !o.fontSize) {
    const ref = blockMetrics(probe, o, lines, 100);
    px = Math.floor((100 * avail) / ref.height);
    // Nudge down until the real (non-linear, hinted) metrics fit.
    while (px > 4 && blockMetrics(probe, o, lines, px).height > avail) px--;
  } else {
    px = Number(o.fontSize);
  }
  const m = blockMetrics(probe, o, lines, px);
  const stretch = (Number(o.stretch) || 100) / 100;
  const w = Math.ceil(m.width * stretch) + 2;
  const { c, ctx } = canvas(w, avail);
  ctx.font = cssFont(o, px);
  ctx.textBaseline = 'alphabetic';
  const top = Math.round((avail - m.height) / 2);
  lines.forEach((l, i) => {
    const lw = m.widths[i] * stretch;
    const x = o.align === 'center' ? (w - lw) / 2 : o.align === 'right' ? w - lw - 1 : 1;
    ctx.save();
    ctx.translate(x, top + m.asc + i * m.pitch);
    ctx.scale(stretch, 1);
    ctx.fillText(l, 0, 0);
    ctx.restore();
  });
  return { c, w, h: avail, px, overflow: m.height > avail + 0.5 };
}

// --- image ----------------------------------------------------------------
function renderImage(o, avail) {
  const img = o.image;
  if (!img) return null;
  const scale = (avail * (Number(o.imageScale) || 100)) / 100 / img.naturalHeight;
  const w = Math.max(1, Math.round(img.naturalWidth * scale));
  const h = Math.max(1, Math.round(img.naturalHeight * scale));
  const { c, ctx } = canvas(w, avail);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, Math.round((avail - h) / 2), w, h);
  return { c, w, h: avail };
}

// --- whole label ------------------------------------------------------------
export const DEFAULTS = {
  text: 'Hello!',
  font: 'sans-serif',
  bold: true,
  italic: false,
  align: 'center',
  fontSize: 'auto',
  lineSpacing: 1.1,
  stretch: 100,
  tapeMm: 12,
  padMm: 2,
  lengthMm: 0,
  border: false,
  invert: false,
  image: null,
  imagePos: 'left',
  imageScale: 100,
  imageDither: true,
  imageThreshold: 128,
  imageInvert: false,
  copies: 1,
  cutGuides: true,
};

// Returns { bitmap: {width, height, bits}, info } for one label (copies applied).
export function renderLabel(opts) {
  const o = { ...DEFAULTS, ...opts };
  const H = printableDots(o.tapeMm);
  const borderW = o.border ? 2 : 0;
  const inset = o.border ? borderW + 2 : 0;
  const avail = H - inset * 2;
  const pad = mmToDots(o.padMm);
  const gap = mmToDots(1.5);

  const text = renderText(o, avail);
  const image = renderImage(o, avail);
  const parts = o.imagePos === 'right' ? [text, image] : [image, text];
  const items = parts.filter(Boolean);
  const contentW = items.reduce((s, p) => s + p.w, 0) + gap * Math.max(0, items.length - 1);

  const naturalW = contentW + 2 * (pad + inset);
  const fixedW = mmToDots(o.lengthMm);
  const W = Math.max(fixedW || naturalW, 2 * inset + 2, 8);
  const warnings = [];
  if (fixedW && naturalW > fixedW) warnings.push(`Content needs ${(naturalW * MM_PER_DOT).toFixed(0)} mm but the length is fixed at ${o.lengthMm} mm; it will be clipped.`);
  if (text?.overflow) warnings.push('Text is taller than the tape and will be clipped. Use a smaller size or fewer lines.');

  // Compose text (threshold) and image (threshold/dither) into one bit array.
  const bits = new Uint8Array(W * H);
  let x = fixedW
    ? o.align === 'left' ? pad + inset : o.align === 'right' ? W - pad - inset - contentW : Math.round((W - contentW) / 2)
    : pad + inset;
  for (const p of items) {
    const isImg = p === image;
    const pb = toBits(p.c.getContext('2d'), p.w, p.h, isImg
      ? { threshold: o.imageThreshold, dither: o.imageDither, invert: o.imageInvert }
      : { threshold: 128 });
    for (let yy = 0; yy < p.h; yy++) {
      for (let xx = 0; xx < p.w; xx++) {
        const X = x + xx, Y = inset + yy;
        if (X >= inset && X < W - inset && pb[yy * p.w + xx]) bits[Y * W + X] = 1;
      }
    }
    x += p.w + gap;
  }

  if (o.invert) for (let i = 0; i < bits.length; i++) bits[i] ^= 1;
  if (o.border) {
    for (let y = 0; y < H; y++) {
      for (let x2 = 0; x2 < W; x2++) {
        const edge = y < borderW || y >= H - borderW || x2 < borderW || x2 >= W - borderW;
        if (edge) bits[y * W + x2] = o.invert ? 0 : 1;
      }
    }
  }

  const single = { width: W, height: H, bits };
  const bitmap = repeat(single, Math.max(1, Math.min(50, Number(o.copies) || 1)), o.cutGuides);
  return {
    bitmap,
    single,
    info: {
      fontPx: text?.px,
      labelMm: W * MM_PER_DOT,
      totalMm: bitmap.width * MM_PER_DOT,
      warnings,
    },
  };
}

// Repeat a label horizontally with an optional dashed cut guide between copies.
function repeat(b, n, guides) {
  if (n === 1) return b;
  const gap = mmToDots(3);
  const W = b.width * n + gap * (n - 1);
  const bits = new Uint8Array(W * b.height);
  for (let k = 0; k < n; k++) {
    const ox = k * (b.width + gap);
    for (let y = 0; y < b.height; y++) bits.set(b.bits.subarray(y * b.width, (y + 1) * b.width), y * W + ox);
    if (guides && k < n - 1) {
      const gx = ox + b.width + Math.floor(gap / 2);
      for (let y = 0; y < b.height; y++) if (y % 6 < 3) bits[y * W + gx] = 1;
    }
  }
  return { width: W, height: b.height, bits };
}

// Draw a bitmap on a canvas as it will look on tape.
export function drawPreview(cv, bitmap, { tapeMm = 12, scale = 4, tapeColor = '#fdfdf8', inkColor = '#111' } = {}) {
  const tapeDots = Math.round(tapeMm / MM_PER_DOT);
  const lead = 6; // a little tape beyond the print area on each side
  const W = bitmap.width + lead * 2;
  cv.width = W * scale;
  cv.height = tapeDots * scale;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = tapeColor;
  ctx.fillRect(0, 0, cv.width, cv.height);
  ctx.fillStyle = inkColor;
  const oy = Math.floor((tapeDots - bitmap.height) / 2);
  for (let y = 0; y < bitmap.height; y++) {
    let run = -1;
    for (let x = 0; x <= bitmap.width; x++) {
      const on = x < bitmap.width && bitmap.bits[y * bitmap.width + x];
      if (on && run < 0) run = x;
      if (!on && run >= 0) {
        ctx.fillRect((lead + run) * scale, (oy + y) * scale, (x - run) * scale, scale);
        run = -1;
      }
    }
  }
}
