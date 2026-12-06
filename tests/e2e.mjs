// End-to-end check in real Chromium with a simulated Bluetooth printer.
// Usage: node tests/e2e.mjs [screenshotDir]
import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const shots = process.argv[2];
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.cjs': 'text/javascript', '.woff2': 'font/woff2' };
const server = createServer(async (req, res) => {
  try {
    const p = join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname.replace(/\/$/, '/index.html')));
    res.writeHead(200, { 'content-type': types[extname(p)] || 'application/octet-stream' });
    res.end(await readFile(p));
  } catch { res.writeHead(404); res.end(); }
}).listen(0);
const url = `http://localhost:${server.address().port}/`;

const fail = (m) => { console.error('FAIL:', m); process.exitCode = 1; };
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 900 }, deviceScaleFactor: shots ? 2 : 1 });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
page.on('dialog', (d) => { errors.push(`dialog: ${d.message()}`); d.dismiss(); });

await page.addInitScript({ content: await readFile(join(root, 'tests/fake-printer.cjs'), 'utf8') });
await page.addInitScript(() => {
  const fake = window.makeFakePrinter({ widthMm: 12, tapeColor: 0x06, textColor: 0x08 });
  window.__fake = fake;
  const port = {
    getInfo: () => ({ bluetoothServiceClassId: '00001101-0000-1000-8000-00805f9b34fb' }),
    async open() {
      this.readable = new ReadableStream({
        async pull(c) {
          for (;;) {
            const b = fake.take();
            if (b.length) return c.enqueue(b);
            await new Promise((r) => setTimeout(r, 15));
          }
        },
      });
      this.writable = new WritableStream({ write: (b) => fake.feed(b) });
    },
    async setSignals() {},
    async close() {},
  };
  Object.defineProperty(navigator, 'serial', { value: { requestPort: async () => port, getPorts: async () => [port] } });
});

await page.goto(url);
await page.fill('#text', 'Spices\nCumin');
await page.waitForTimeout(200);
if (shots) await page.screenshot({ path: `${shots}/01-design.png`, fullPage: true });

await page.click('#connectBtn');
await page.waitForSelector('#connState.on', { timeout: 10000 });
const info = await page.textContent('#printerInfo');
if (!/12 mm laminated tape · Black on Yellow/.test(info)) fail(`printer info: ${info}`);

await page.click('#printBtn');
await page.waitForFunction(() => window.__fake.jobs.length === 1, null, { timeout: 15000 });
await page.waitForFunction(() => !document.querySelector('#printBtn').disabled);

// Compare what the "printer" received with the preview bitmap the app rendered.
const r = await page.evaluate(async () => {
  const { renderLabel } = await import('/js/render.js');
  const saved = JSON.parse(localStorage.getItem('cube-label-studio:v1'));
  const { bitmap } = renderLabel(saved);
  const job = window.__fake.jobs[0];
  let diff = 0, ink = 0;
  for (let x = 0; x < bitmap.width; x++) for (let y = 0; y < bitmap.height; y++) {
    const dot = 32 + y;
    const on = (job.lines[x][dot >> 3] >> (7 - (dot & 7))) & 1;
    if (on !== bitmap.bits[y * bitmap.width + x]) diff++;
    ink += on;
  }
  return { lines: job.lines.length, width: bitmap.width, diff, ink, log: document.querySelector('#log').textContent };
});
console.log(`job: ${r.lines} lines, bitmap width ${r.width}, ink dots ${r.ink}, mismatches ${r.diff}`);
if (r.lines !== r.width || r.diff || r.ink < 200) fail('printed raster does not match preview');
if (!/Printed in/.test(r.log)) fail('no completion in log');

// Exercise the other controls.
await page.click('#border');
await page.click('#invert');
await page.fill('#copies', '3');
await page.dispatchEvent('#copies', 'input');
await page.selectOption('#tapeMm', '9');
await page.waitForTimeout(200);
if (shots) await page.screenshot({ path: `${shots}/02-options.png`, fullPage: true });
await page.selectOption('#tapeMm', '12');
await page.click('#invert');
await page.fill('#copies', '1');
await page.dispatchEvent('#copies', 'input');
await page.setInputFiles('#imageFile', { name: 'dot.svg', mimeType: 'image/svg+xml',
  buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"><circle cx="20" cy="20" r="18" fill="black"/><path d="M12 20l6 6 10-12" stroke="white" stroke-width="4" fill="none"/></svg>') });
await page.waitForSelector('#imageOpts:not([hidden])');
await page.waitForTimeout(200);
if (shots) await page.screenshot({ path: `${shots}/03-picture.png`, fullPage: true });

// Symbol picker + bundled fonts + emoji styles.
await page.$eval('#imageClear', (b) => b.click()); // full-page screenshots can shift layout mid-click
if (!(await page.$eval('#imageOpts', (e) => e.hidden))) fail('picture was not removed');
await page.click('#border');
await page.fill('#text', 'Hot ');
await page.focus('#text');
await page.press('#text', 'End');
await page.click('#symbolsBtn');
await page.fill('#symSearch', 'chili');
await page.waitForTimeout(300);
if (shots) await page.screenshot({ path: `${shots}/04-picker-search.png` });
await page.click('#symGrid .sym');
await page.fill('#symSearch', '');
await page.dispatchEvent('#symSearch', 'input');
await page.click('#symTabs button:has-text("Electrical")');
await page.waitForTimeout(400);
if (shots) await page.screenshot({ path: `${shots}/05-picker.png` });
await page.click('#symGrid .sym[title="power on off"]');
await page.click('#symClose');
const txt = await page.inputValue('#text');
if (txt !== 'Hot 🌶⏻') fail(`picker inserted wrong text: ${JSON.stringify(txt)}`);

await page.fill('#text', 'Sauce 🌶 ★\n⚠ ⏚ 🔌 →');
await page.dispatchEvent('#text', 'input');
await page.waitForFunction(() => document.fonts.check('16px "Noto Emoji"', '🌶') && document.fonts.check('16px "Noto Sans Symbols 2"', '⏚'));
await page.waitForTimeout(300);
if (shots) await page.locator('.preview-card').screenshot({ path: `${shots}/06-emoji-mono.png` });
// Every symbol should actually produce ink (no blank boxes / missing glyphs).
const blank = await page.evaluate(async () => {
  const { renderLabel } = await import('/js/render.js');
  const { SYMBOLS } = await import('/js/symbols.js');
  const all = [...new Set(Object.values(SYMBOLS).flat().map((x) => x[0]))];
  await Promise.all(['Noto Emoji', 'Noto Sans Symbols 2', 'Noto Sans Symbols', 'Atkinson Hyperlegible'].map((f) => document.fonts.load(`16px "${f}"`, all.join(''))));
  const out = [];
  for (const ch of all) {
    const { single } = renderLabel({ text: ch, padMm: 0, font: 'Atkinson Hyperlegible' });
    if (single.bits.reduce((a, b) => a + b, 0) < 20) out.push(ch);
  }
  return out;
});
if (blank.length) fail(`symbols with no ink: ${blank.join(' ')}`);
await page.selectOption('#emojiStyle', 'color');
await page.waitForTimeout(300);
if (shots) await page.locator('.preview-card').screenshot({ path: `${shots}/07-emoji-color.png` });
for (const f of ['Oswald', 'Silkscreen', 'Caveat']) {
  await page.selectOption('#font', f);
  await page.waitForFunction((f) => document.fonts.check(`bold 16px "${f}"`), f);
}
await page.selectOption('#emojiStyle', 'mono');
await page.selectOption('#font', 'Bebas Neue');
await page.fill('#text', 'Garage ⚡ 20A\nBreaker 7');
await page.dispatchEvent('#text', 'input');
await page.waitForTimeout(500);
if (shots) await page.locator('.preview-card').screenshot({ path: `${shots}/08-bebas.png` });

console.log(r.log.trim());
if (errors.length) fail(`page errors: ${errors.join(' | ')}`);
await browser.close();
server.close();
console.log(process.exitCode ? 'E2E FAILED' : 'E2E OK');
