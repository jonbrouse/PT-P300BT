// Brother P-touch raster protocol for the PT-P300BT ("P-touch Cube").
//
// Pure functions + a small Printer class driven by an abstract transport, so
// this file runs unchanged in the browser and in Node (for tests).
//
// The print head has 128 dots at 180 dpi. Each raster line is 16 bytes
// (128 bits, MSB first, 1 = black dot) and one line is printed per dot of tape
// length. On 12 mm tape only the middle ~64 dots land on the tape.

export const HEAD_DOTS = 128;
export const LINE_BYTES = HEAD_DOTS / 8;
export const DPI = 180;
export const MM_PER_DOT = 25.4 / DPI;

// Printable band (dots) for each tape width the Cube accepts. 12 mm -> 64 dots
// is the empirically safe band; narrower tapes scale proportionally.
export const TAPE_WIDTHS_MM = [3.5, 6, 9, 12];
export function printableDots(tapeMm) {
  const mm = Math.max(3.5, Math.min(12, Number(tapeMm) || 12));
  return Math.round((64 * mm) / 12);
}

// ---------------------------------------------------------------------------
// Commands
// ---------------------------------------------------------------------------
const ESC = 0x1b;

export const cmd = {
  invalidate: (n = 64) => new Uint8Array(n),
  initialize: () => Uint8Array.of(ESC, 0x40),
  statusRequest: () => Uint8Array.of(ESC, 0x69, 0x53),
  rasterMode: () => Uint8Array.of(ESC, 0x69, 0x61, 0x01),
  // ESC i z: print information. Fields valid: width | quality | recovery.
  printInfo: ({ mediaType, widthMm, lengthMm = 0, rasterLines, page = 0 }) => {
    const b = new Uint8Array(13);
    b.set([ESC, 0x69, 0x7a, 0x04 | 0x40 | 0x80, mediaType & 0xff, widthMm & 0xff, lengthMm & 0xff]);
    new DataView(b.buffer).setUint32(7, rasterLines >>> 0, true);
    b[11] = page;
    b[12] = 0;
    return b;
  },
  // ESC i M: bit 6 = "auto cut" (on the Cube: print a cut boundary mark).
  mode: ({ cutMark = false } = {}) => Uint8Array.of(ESC, 0x69, 0x4d, cutMark ? 0x40 : 0x00),
  // ESC i K: bit 3 = no chain printing (feed the end of the label out).
  advancedMode: ({ chain = false } = {}) => Uint8Array.of(ESC, 0x69, 0x4b, chain ? 0x00 : 0x08),
  margin: (dots = 0) => Uint8Array.of(ESC, 0x69, 0x64, dots & 0xff, (dots >> 8) & 0xff),
  compression: (on = true) => Uint8Array.of(0x4d, on ? 0x02 : 0x00),
  zeroLine: () => Uint8Array.of(0x5a),
  rasterLine: (payload) => {
    const b = new Uint8Array(3 + payload.length);
    b[0] = 0x47;
    b[1] = payload.length & 0xff;
    b[2] = (payload.length >> 8) & 0xff;
    b.set(payload, 3);
    return b;
  },
  printAndFeed: () => Uint8Array.of(0x1a),
};

// ---------------------------------------------------------------------------
// PackBits (TIFF) run-length encoding
// ---------------------------------------------------------------------------
export function packbits(data) {
  const out = [];
  let i = 0;
  const n = data.length;
  while (i < n) {
    let run = 1;
    while (i + run < n && run < 128 && data[i + run] === data[i]) run++;
    if (run >= 2) {
      out.push((257 - run) & 0xff, data[i]);
      i += run;
      continue;
    }
    const start = i;
    while (i < n && i - start < 128) {
      if (i + 1 < n && data[i] === data[i + 1]) break;
      i++;
    }
    out.push(i - start - 1);
    for (let k = start; k < i; k++) out.push(data[k]);
  }
  return Uint8Array.from(out);
}

export function unpackbits(data) {
  const out = [];
  let i = 0;
  while (i < data.length) {
    const h = data[i++];
    if (h < 128) {
      for (let k = 0; k <= h; k++) out.push(data[i++]);
    } else if (h > 128) {
      const v = data[i++];
      for (let k = 0; k < 257 - h; k++) out.push(v);
    }
  }
  return Uint8Array.from(out);
}

// ---------------------------------------------------------------------------
// Bitmap -> raster lines
// ---------------------------------------------------------------------------
// A bitmap is { width, height, bits } where width runs along the tape (one
// raster line per column), height runs across the tape (<= 128) and
// bits[y * width + x] is 1 for a black dot. The bitmap is centred on the head.
export function bitmapToLines(bitmap) {
  const { width, height, bits } = bitmap;
  if (height > HEAD_DOTS) throw new Error(`Bitmap is ${height} dots tall; the head has ${HEAD_DOTS}.`);
  const offset = Math.floor((HEAD_DOTS - height) / 2);
  const lines = [];
  for (let x = 0; x < width; x++) {
    const line = new Uint8Array(LINE_BYTES);
    for (let y = 0; y < height; y++) {
      if (bits[y * width + x]) {
        const dot = offset + y;
        line[dot >> 3] |= 0x80 >> (dot & 7);
      }
    }
    lines.push(line);
  }
  return lines;
}

// Build the complete byte stream for one print job, as an array of chunks
// (one per command / raster line) so the caller can pace and report progress.
export function buildJob(lines, { mediaType = 0x01, widthMm = 12, margin = 0, cutMark = false, compress = true } = {}) {
  const chunks = [
    cmd.invalidate(),
    cmd.initialize(),
    cmd.rasterMode(),
    cmd.printInfo({ mediaType, widthMm, rasterLines: lines.length }),
    cmd.mode({ cutMark }),
    cmd.advancedMode({ chain: false }),
    cmd.margin(margin),
    cmd.compression(compress),
  ];
  for (const line of lines) {
    if (line.every((b) => b === 0)) chunks.push(cmd.zeroLine());
    else chunks.push(cmd.rasterLine(compress ? packbits(line) : line));
  }
  chunks.push(cmd.printAndFeed());
  return chunks;
}

// ---------------------------------------------------------------------------
// Status (32-byte reply)
// ---------------------------------------------------------------------------
const ERRORS = [
  'No media', 'Expansion buffer full', 'Communication error', 'Communication buffer full',
  'Cover open', 'Overheating / cancelled', 'Feed error', 'System error',
  'Media not loaded', 'End of media', 'Cutter jam', 'Low battery',
  'Printer in use', 'Printer not powered', 'High voltage', 'Fan error',
];
const MEDIA_TYPES = {
  0x00: 'No tape', 0x01: 'Laminated tape', 0x03: 'Non-laminated tape',
  0x11: 'Heat-shrink tube', 0x17: 'Heat-shrink tube', 0x4a: 'Continuous tape',
  0x4b: 'Die-cut labels', 0xff: 'Incompatible tape',
};
const STATUS_TYPES = {
  0x00: 'Status reply', 0x01: 'Printing completed', 0x02: 'Error',
  0x03: 'Exit IF mode', 0x04: 'Turned off', 0x05: 'Notification', 0x06: 'Phase change',
};
const TAPE_COLORS = {
  0x01: 'White', 0x02: 'Other', 0x03: 'Clear', 0x04: 'Red', 0x05: 'Blue', 0x06: 'Yellow',
  0x07: 'Green', 0x08: 'Black', 0x09: 'Clear (white text)', 0x20: 'Matte white',
  0x21: 'Matte clear', 0x22: 'Matte silver', 0x23: 'Satin gold', 0x24: 'Satin silver',
  0x30: 'Blue (D)', 0x31: 'Red (D)', 0x40: 'Fluorescent orange', 0x41: 'Fluorescent yellow',
  0x50: 'Berry pink (S)', 0x51: 'Light gray (S)', 0x52: 'Lime green (S)',
  0x60: 'Yellow (F)', 0x61: 'Pink (F)', 0x62: 'Blue (F)', 0x70: 'White (heat-shrink)',
  0x90: 'White (flex ID)', 0x91: 'Yellow (flex ID)', 0xf0: 'Cleaning', 0xf1: 'Stencil',
};
const TEXT_COLORS = {
  0x01: 'White', 0x02: 'Other', 0x04: 'Red', 0x05: 'Blue', 0x08: 'Black', 0x0a: 'Gold',
  0x62: 'Blue (F)', 0xf0: 'Cleaning', 0xf1: 'Stencil',
};
const MODELS = { 0x72: 'PT-P300BT', 0x68: 'PT-P750W', 0x66: 'PT-E550W', 0x76: 'PT-P710BT' };

export function parseStatus(b) {
  if (!b || b.length !== 32) throw new Error(`Expected a 32-byte status, got ${b ? b.length : 0}`);
  if (b[0] !== 0x80 || b[1] !== 0x20) throw new Error('Not a printer status reply');
  const errorBits = (b[8] << 8) | b[9];
  const errors = ERRORS.filter((_, i) => errorBits & (1 << i));
  return {
    raw: Uint8Array.from(b),
    model: MODELS[b[4]] || `0x${b[4].toString(16)}`,
    errorBits,
    errors,
    widthMm: b[10],
    mediaType: b[11],
    mediaName: MEDIA_TYPES[b[11]] || `Unknown (0x${b[11].toString(16)})`,
    statusType: b[18],
    statusName: STATUS_TYPES[b[18]] || `0x${b[18].toString(16)}`,
    phaseType: b[19],
    phase: (b[20] << 8) | b[21],
    notification: b[22],
    tapeColor: TAPE_COLORS[b[24]] || (b[24] ? `0x${b[24].toString(16)}` : 'None'),
    textColor: TEXT_COLORS[b[25]] || (b[25] ? `0x${b[25].toString(16)}` : 'None'),
    get ready() {
      return this.errorBits === 0 && this.phaseType === 0 && this.phase === 0;
    },
  };
}

// ---------------------------------------------------------------------------
// Printer: drives a transport { write(bytes), read(n, timeoutMs), clearInput() }
// ---------------------------------------------------------------------------
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export class Printer {
  constructor(transport, { log = () => {} } = {}) {
    this.t = transport;
    this.log = log;
  }

  async getStatus({ attempts = 5, timeoutMs = 1500 } = {}) {
    for (let i = 1; i <= attempts; i++) {
      await this.t.clearInput();
      await this.t.write(cmd.invalidate());
      await this.t.write(cmd.initialize());
      await this.t.write(cmd.statusRequest());
      const reply = await this.t.read(32, timeoutMs);
      if (reply.length === 32) return parseStatus(reply);
      this.log(`No status reply yet (attempt ${i}/${attempts}, ${reply.length} bytes)`);
      await sleep(200);
    }
    throw new Error('The printer did not answer. Is it switched on and connected?');
  }

  async print(bitmap, { margin = 0, cutMark = false, onProgress = () => {}, timeoutMs = 60000 } = {}) {
    const status = await this.getStatus();
    if (!status.ready) {
      const why = status.errors.length ? status.errors.join(', ') : `busy (phase ${status.phaseType}/${status.phase})`;
      throw new Error(`Printer not ready: ${why}`);
    }
    if (status.mediaType === 0x00 || status.widthMm === 0) throw new Error('No tape is loaded.');

    const lines = bitmapToLines(bitmap);
    const chunks = buildJob(lines, { mediaType: status.mediaType, widthMm: status.widthMm, margin, cutMark });
    this.log(`Sending ${lines.length} raster lines (${(lines.length * MM_PER_DOT).toFixed(1)} mm)`);
    await this.t.clearInput();

    // Coalesce small chunks into ~512-byte writes: far fewer round trips over
    // Bluetooth than one write per raster line.
    let buf = [];
    let size = 0;
    const flush = async () => {
      if (!size) return;
      const out = new Uint8Array(size);
      let o = 0;
      for (const c of buf) { out.set(c, o); o += c.length; }
      await this.t.write(out);
      buf = [];
      size = 0;
    };
    for (let i = 0; i < chunks.length; i++) {
      buf.push(chunks[i]);
      size += chunks[i].length;
      if (size >= 512) {
        await flush();
        onProgress(i / chunks.length);
      }
    }
    await flush();
    onProgress(1);
    return this.waitForCompletion(timeoutMs);
  }

  async waitForCompletion(timeoutMs = 60000) {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      const reply = await this.t.read(32, Math.min(2000, deadline - Date.now()));
      if (reply.length < 32) continue;
      const s = parseStatus(reply);
      this.log(`Printer: ${s.statusName}`);
      if (s.statusType === 0x01) return s;
      if (s.statusType === 0x02 || s.errorBits) throw new Error(`Printer error: ${s.errors.join(', ') || 'unknown'}`);
      if (s.statusType === 0x04) throw new Error('Printer turned off during the job.');
    }
    throw new Error('Timed out waiting for the printer to finish.');
  }
}
