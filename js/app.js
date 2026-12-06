import { Printer, MM_PER_DOT, printableDots } from './protocol.js';
import { renderLabel, drawPreview, DEFAULTS } from './render.js';
import { SerialTransport, serialSupported } from './transport.js';
import { BUNDLED, registerBundledFonts, ensureFonts } from './fonts.js';
import { SYMBOLS } from './symbols.js';

const $ = (id) => document.getElementById(id);
const STORE = 'cube-label-studio:v1';

// ---------------------------------------------------------------- state ----
const saved = (() => { try { return JSON.parse(localStorage.getItem(STORE)) || {}; } catch { return {}; } })();
const state = { ...DEFAULTS, ...saved, image: null };
let transport = null;
let printer = null;
let lastStatus = null;
let busy = false;
let current = null; // last render result

// ----------------------------------------------------------------- fonts ---
const CANDIDATE_FONTS = [
  'Arial', 'Arial Black', 'Helvetica', 'Helvetica Neue', 'Verdana', 'Tahoma', 'Trebuchet MS', 'Segoe UI',
  'Roboto', 'Open Sans', 'Ubuntu', 'DejaVu Sans', 'Liberation Sans', 'Noto Sans', 'Inter', 'Futura', 'Gill Sans',
  'Avenir', 'Avenir Next', 'Impact', 'Franklin Gothic Medium', 'Calibri', 'Candara',
  'Georgia', 'Times New Roman', 'Palatino', 'Book Antiqua', 'Cambria', 'Garamond', 'Baskerville', 'DejaVu Serif',
  'Courier New', 'Consolas', 'Menlo', 'Monaco', 'DejaVu Sans Mono', 'Cascadia Code', 'Source Code Pro',
  'Comic Sans MS', 'Brush Script MT', 'Chalkboard', 'Marker Felt', 'Papyrus', 'Copperplate', 'Rockwell',
];
function fontInstalled(name) {
  const ctx = document.createElement('canvas').getContext('2d');
  const sample = 'mmmmmmmmmmlli10WQ@';
  return ['monospace', 'serif', 'sans-serif'].some((base) => {
    ctx.font = `72px ${base}`;
    const w0 = ctx.measureText(sample).width;
    ctx.font = `72px "${name}", ${base}`;
    return ctx.measureText(sample).width !== w0;
  });
}
function fillFonts(extra) {
  const sel = $('font');
  const groups = [
    ['Included with this app', BUNDLED.map((f) => [f.family, `${f.family} (${f.note})`])],
    ['On this computer', [['sans-serif', 'Sans-serif'], ['serif', 'Serif'], ['monospace', 'Monospace'],
      ...CANDIDATE_FONTS.filter(fontInstalled).map((f) => [f, f])]],
  ];
  if (extra?.length) groups.push(['Loaded from file', extra.map((f) => [f, f])]);
  sel.innerHTML = '';
  for (const [label, opts] of groups) {
    const g = document.createElement('optgroup');
    g.label = label;
    for (const [v, text] of opts) {
      const o = document.createElement('option');
      o.value = v;
      o.textContent = text;
      g.append(o);
    }
    sel.append(g);
  }
  if (![...sel.options].some((o) => o.value === state.font)) state.font = DEFAULTS.font;
  sel.value = state.font;
}
const loadedFonts = [];

// ------------------------------------------------------------------- log ---
function log(msg) {
  const t = new Date().toLocaleTimeString();
  $('log').textContent += `[${t}] ${msg}\n`;
  $('log').scrollTop = 1e9;
}

// ----------------------------------------------------------- bind controls -
const num = (v) => Number(v);
const bindings = {
  text: ['value', String], tapeMm: ['value', num], padMm: ['value', num], lengthMm: ['value', num],
  lineSpacing: ['value', num], stretch: ['value', num], border: ['checked', Boolean], invert: ['checked', Boolean],
  imagePos: ['value', String], imageScale: ['value', num], imageDither: ['checked', Boolean],
  imageInvert: ['checked', Boolean], imageThreshold: ['value', num], copies: ['value', num],
  cutGuides: ['checked', Boolean], font: ['value', String], emojiStyle: ['value', String],
};
function syncControls() {
  for (const [id, [prop]] of Object.entries(bindings)) $(id)[prop] = state[id];
  $('autoSize').checked = state.fontSize === 'auto';
  $('fontSize').disabled = state.fontSize === 'auto';
  if (state.fontSize !== 'auto') $('fontSize').value = state.fontSize;
  $('bold').setAttribute('aria-pressed', state.bold);
  $('italic').setAttribute('aria-pressed', state.italic);
  for (const b of $('alignGroup').children) b.setAttribute('aria-pressed', b.dataset.align === state.align);
  $('lineSpacingOut').textContent = `${state.lineSpacing.toFixed(2)}×`;
  $('stretchOut').textContent = `${state.stretch}%`;
  $('imageScaleOut').textContent = `${state.imageScale}%`;
  $('imageOpts').hidden = $('imageClear').hidden = !state.image;
  $('tapeHint').textContent = `Printable height on ${state.tapeMm} mm tape: ${printableDots(state.tapeMm)} dots (≈${(printableDots(state.tapeMm) * MM_PER_DOT).toFixed(1)} mm).`;
}
for (const [id, [prop, cast]] of Object.entries(bindings)) {
  $(id).addEventListener('input', () => { state[id] = cast($(id)[prop]); update(); });
}
$('autoSize').addEventListener('change', () => {
  state.fontSize = $('autoSize').checked ? 'auto' : current?.info.fontPx || 48;
  update();
});
$('fontSize').addEventListener('input', () => { state.fontSize = num($('fontSize').value); update(); });
$('bold').addEventListener('click', () => { state.bold = !state.bold; update(); });
$('italic').addEventListener('click', () => { state.italic = !state.italic; update(); });
$('alignGroup').addEventListener('click', (e) => {
  const a = e.target.closest('[data-align]')?.dataset.align;
  if (a) { state.align = a; update(); }
});
// Preview zoom (screen pixels per printer dot), remembered separately.
const ZOOM_KEY = 'cube-label-studio:zoom2';
const REAL_SIZE = 96 / 180; // CSS pixels are 1/96 in; the printer has 180 dots/in
$('zoom').value = localStorage.getItem(ZOOM_KEY) || 0.75;
$('zoom').addEventListener('input', () => {
  localStorage.setItem(ZOOM_KEY, $('zoom').value);
  update(false);
});
$('zoomReal').addEventListener('click', () => {
  $('zoom').value = REAL_SIZE;
  localStorage.setItem(ZOOM_KEY, REAL_SIZE);
  update(false);
});

$('fontFile').addEventListener('change', async (e) => {
  const f = e.target.files[0];
  if (!f) return;
  const name = f.name.replace(/\.[^.]+$/, '');
  try {
    const face = new FontFace(name, await f.arrayBuffer());
    await face.load();
    document.fonts.add(face);
    loadedFonts.push(name);
    state.font = name;
    fillFonts(loadedFonts);
    log(`Loaded font "${name}" (only for this session)`);
    update();
  } catch (err) {
    alert(`Couldn't load that font: ${err.message}`);
  }
  e.target.value = '';
});

$('imageFile').addEventListener('change', (e) => {
  const f = e.target.files[0];
  if (!f) return;
  const img = new Image();
  img.onload = () => {
    state.image = img;
    // Logos and icons look best without dithering; photos with it.
    state.imageDither = /jpe?g|webp|heic/i.test(f.type);
    update();
  };
  img.onerror = () => alert('That file could not be read as an image.');
  img.src = URL.createObjectURL(f);
  e.target.value = '';
});
$('imageClear').addEventListener('click', () => { state.image = null; update(); });

// --------------------------------------------------------- symbol picker ---
let symCategory = Object.keys(SYMBOLS)[0];
let caret = null; // textarea selection to restore when inserting
$('text').addEventListener('blur', () => { caret = [$('text').selectionStart, $('text').selectionEnd]; });

function fillSymbols() {
  const q = $('symSearch').value.trim().toLowerCase();
  $('symTabs').innerHTML = '';
  for (const cat of Object.keys(SYMBOLS)) {
    const b = document.createElement('button');
    b.className = 'tog';
    b.textContent = cat;
    b.setAttribute('aria-pressed', !q && cat === symCategory);
    b.onclick = () => { symCategory = cat; $('symSearch').value = ''; fillSymbols(); };
    $('symTabs').append(b);
  }
  const list = q
    ? Object.values(SYMBOLS).flat().filter(([c, k], i, all) => k.includes(q) && all.findIndex((x) => x[0] === c) === i)
    : SYMBOLS[symCategory];
  $('symGrid').innerHTML = '';
  for (const [ch, name] of list) {
    const b = document.createElement('button');
    b.className = 'sym';
    b.textContent = ch;
    b.title = name;
    b.setAttribute('aria-label', name);
    b.onclick = () => insertSymbol(ch);
    $('symGrid').append(b);
  }
  if (!list.length) $('symGrid').textContent = 'No matches.';
}
function insertSymbol(ch) {
  const t = $('text');
  const [a, b] = caret || [t.value.length, t.value.length];
  t.setRangeText(ch, a, b, 'end');
  caret = [t.selectionStart, t.selectionEnd];
  state.text = t.value;
  update();
}
$('symbolsBtn').addEventListener('click', () => {
  if (!caret) caret = [$('text').value.length, $('text').value.length];
  fillSymbols();
  $('symbols').showModal();
  $('symSearch').focus();
});
$('symSearch').addEventListener('input', fillSymbols);
$('symClose').addEventListener('click', () => $('symbols').close());
$('symbols').addEventListener('click', (e) => { if (e.target === $('symbols')) $('symbols').close(); });

// --------------------------------------------------------------- render ---
function update(persist = true) {
  syncControls();
  current = renderLabel(state);
  // Bundled fonts download on first use; re-render once they arrive.
  ensureFonts(state, state.text).then((loaded) => loaded && update(false));
  const zoom = num($('zoom').value);
  drawPreview($('preview'), current.bitmap, { tapeMm: state.tapeMm, zoom, ...tapeColors() });
  $('zoomOut').textContent = Math.abs(zoom - REAL_SIZE) < 0.01 ? 'actual size' : `${Math.round((zoom / REAL_SIZE) * 100)}%`;
  const i = current.info;
  const copies = state.copies > 1 ? ` · ${state.copies} copies = ${(i.totalMm / 10).toFixed(1)} cm` : '';
  $('meta').textContent = `Label ${(i.labelMm / 10).toFixed(1)} cm long${copies}${i.fontPx ? ` · text ${i.fontPx}px` : ''}`;
  $('warnings').innerHTML = '';
  for (const w of i.warnings) {
    const li = document.createElement('li');
    li.textContent = w;
    $('warnings').append(li);
  }
  if (persist) {
    const { image, ...rest } = state;
    localStorage.setItem(STORE, JSON.stringify(rest));
  }
}

// Tint the preview to the loaded tape when we know it.
const COLOR_CSS = { White: '#fdfdf8', Clear: '#e9eef0', Red: '#d8353a', Blue: '#2a63c9', Yellow: '#f4d23c', Green: '#3a9c52', Black: '#1b1b1b', Gold: '#c8a24a', 'Matte white': '#f6f5ef' };
function tapeColors() {
  if (!lastStatus) return {};
  return { tapeColor: COLOR_CSS[lastStatus.tapeColor] || '#fdfdf8', inkColor: COLOR_CSS[lastStatus.textColor] || '#111' };
}

// ------------------------------------------------------------- printer ---
function setConn(text, cls) {
  $('connState').textContent = text;
  $('connState').className = `pill ${cls}`;
}
function setBusy(b) {
  busy = b;
  $('printBtn').disabled = b || !printer;
  $('statusBtn').disabled = b || !printer;
  $('connectBtn').disabled = b;
}
function describe(s) {
  if (!s.widthMm) return 'No tape loaded';
  return `${s.widthMm} mm ${s.mediaName.toLowerCase()} · ${s.textColor} on ${s.tapeColor}`;
}
function showStatus(s) {
  lastStatus = s;
  $('printerInfo').textContent = `${s.model}: ${describe(s)}${s.errors.length ? ` · ⚠ ${s.errors.join(', ')}` : ''}`;
  setConn(s.errors.length ? s.errors[0] : 'Connected', s.errors.length ? 'err' : 'on');
  if (s.widthMm && [...$('tapeMm').options].some((o) => num(o.value) === s.widthMm) && state.tapeMm !== s.widthMm) {
    state.tapeMm = s.widthMm;
    log(`Tape width set to the loaded ${s.widthMm} mm tape`);
  }
  update();
}

async function disconnect() {
  if (transport) await transport.close();
  transport = printer = null;
  lastStatus = null;
  $('connectBtn').textContent = 'Connect printer';
  $('printerInfo').textContent = '';
  setConn('Not connected', 'off');
  setBusy(false);
}

async function connect() {
  if (printer) return disconnect();
  setBusy(true);
  setConn('Connecting…', 'busy');
  try {
    transport = await SerialTransport.choose();
    log(`Opening ${transport.info}…`);
    await transport.open();
    transport.onDisconnect = (e) => { log(`Connection lost: ${e.message}`); disconnect(); };
    printer = new Printer(transport, { log });
    const s = await printer.getStatus();
    log(`Connected to ${s.model}`);
    $('connectBtn').textContent = 'Disconnect';
    showStatus(s);
  } catch (e) {
    if (e.name === 'NotFoundError') log('No printer selected.');
    else log(`Could not connect: ${e.message}`);
    if (transport) await transport.close().catch(() => {});
    transport = printer = null;
    setConn(e.name === 'NotFoundError' ? 'Not connected' : 'Connection failed', e.name === 'NotFoundError' ? 'off' : 'err');
    if (e.name !== 'NotFoundError') alert(`Couldn't connect to the printer.\n\n${e.message}\n\nMake sure it's on, paired in your OS Bluetooth settings, and not connected to your phone.`);
  } finally {
    setBusy(false);
  }
}

async function checkStatus() {
  setBusy(true);
  try { showStatus(await printer.getStatus()); } catch (e) { log(e.message); setConn('No response', 'err'); }
  finally { setBusy(false); }
}

async function print() {
  if (!printer || busy) return;
  if (lastStatus?.widthMm && lastStatus.widthMm < state.tapeMm &&
      !confirm(`This label is designed for ${state.tapeMm} mm tape but ${lastStatus.widthMm} mm tape is loaded. Print anyway?`)) return;
  setBusy(true);
  setConn('Printing…', 'busy');
  $('progress').hidden = false;
  $('progress').value = 0;
  try {
    const t0 = performance.now();
    const s = await printer.print(current.bitmap, {
      onProgress: (p) => { $('progress').value = p; },
    });
    log(`Printed in ${((performance.now() - t0) / 1000).toFixed(1)} s`);
    showStatus(s);
  } catch (e) {
    log(`Print failed: ${e.message}`);
    setConn('Print failed', 'err');
    alert(e.message);
  } finally {
    setBusy(false);
    setTimeout(() => { $('progress').hidden = true; }, 1200);
  }
}

$('connectBtn').addEventListener('click', connect);
$('statusBtn').addEventListener('click', checkStatus);
$('printBtn').addEventListener('click', print);
document.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); print(); }
});
$('savePng').addEventListener('click', () => {
  const name = (state.text.split('\n')[0].trim() || 'label').replace(/[^\w-]+/g, '_').slice(0, 40);
  $('preview').toBlob((b) => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(b);
    a.download = `${name}.png`;
    a.click();
  });
});

// ------------------------------------------------------------------ boot ---
if (!serialSupported() || !window.isSecureContext) {
  $('unsupported').hidden = false;
  $('connectBtn').disabled = true;
  $('connectBtn').title = 'Web Serial is not available in this browser';
}
registerBundledFonts();
fillFonts();
await ensureFonts(state, state.text);
update(false);
log(serialSupported() ? 'Ready. Click "Connect printer" to pair with your PT-P300BT.' : 'Web Serial unavailable: preview only.');
