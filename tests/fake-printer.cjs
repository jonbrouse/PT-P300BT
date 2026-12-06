// A software PT-P300BT: parses the byte stream the app sends and answers
// like the real printer. Plain script (no imports) so it can be injected into
// a browser page by the end-to-end test as well as imported by Node tests.

function makeFakePrinter({ widthMm = 12, mediaType = 0x01, tapeColor = 0x01, textColor = 0x08, errorBits = 0 } = {}) {
  const status = (type, phaseType = 0) => {
    const b = new Uint8Array(32);
    b.set([0x80, 0x20, 0x42, 0x30, 0x72, 0x30]);
    b[8] = errorBits >> 8; b[9] = errorBits & 0xff;
    b[10] = widthMm; b[11] = mediaType; b[18] = type; b[19] = phaseType;
    b[24] = tapeColor; b[25] = textColor;
    return b;
  };
  const unpack = (d) => {
    const out = [];
    for (let i = 0; i < d.length;) {
      const h = d[i++];
      if (h < 128) { for (let k = 0; k <= h; k++) out.push(d[i++]); }
      else if (h > 128) { const v = d[i++]; for (let k = 0; k < 257 - h; k++) out.push(v); }
    }
    return out;
  };

  const p = {
    rx: [], // bytes not yet parsed
    replies: [], // queued replies for the host
    jobs: [], // completed print jobs: { info, mode, advanced, margin, compression, lines }
    job: null,
    feed(bytes) {
      for (const b of bytes) p.rx.push(b);
      p.parse();
    },
    parse() {
      const r = p.rx;
      for (;;) {
        if (!r.length) return;
        const c = r[0];
        const need = (n) => r.length >= n;
        if (c === 0x00) { r.shift(); continue; }
        if (c === 0x1b) {
          if (!need(2)) return;
          if (r[1] === 0x40) { r.splice(0, 2); p.job = null; continue; }
          if (r[1] !== 0x69 || !need(3)) { if (r[1] !== 0x69) throw new Error(`Unknown ESC ${r[1]}`); return; }
          const op = r[2];
          const len = { 0x53: 0, 0x61: 1, 0x7a: 10, 0x4d: 1, 0x4b: 1, 0x64: 2 }[op];
          if (len === undefined) throw new Error(`Unknown ESC i ${op.toString(16)}`);
          if (!need(3 + len)) return;
          const a = r.splice(0, 3 + len).slice(3);
          p.job = p.job || { lines: [] };
          if (op === 0x53) p.replies.push(status(0x00));
          if (op === 0x7a) p.job.info = { fields: a[0], mediaType: a[1], widthMm: a[2], lengthMm: a[3], rasterLines: a[4] | (a[5] << 8) | (a[6] << 16) | (a[7] << 24), page: a[8] };
          if (op === 0x4d) p.job.mode = a[0];
          if (op === 0x4b) p.job.advanced = a[0];
          if (op === 0x64) p.job.margin = a[0] | (a[1] << 8);
          continue;
        }
        if (c === 0x4d) { if (!need(2)) return; p.job.compression = r[1]; r.splice(0, 2); continue; }
        if (c === 0x5a) { r.shift(); p.job.lines.push(new Array(16).fill(0)); continue; }
        if (c === 0x47) {
          if (!need(3)) return;
          const n = r[1] | (r[2] << 8);
          if (!need(3 + n)) return;
          const d = r.splice(0, 3 + n).slice(3);
          const line = p.job.compression === 2 ? unpack(d) : d;
          if (line.length !== 16) throw new Error(`Raster line decoded to ${line.length} bytes`);
          p.job.lines.push(line);
          continue;
        }
        if (c === 0x1a) {
          r.shift();
          p.jobs.push(p.job);
          p.job = null;
          p.replies.push(status(0x06, 1), status(0x01), status(0x06, 0));
          continue;
        }
        throw new Error(`Unexpected byte 0x${c.toString(16)}`);
      }
    },
    take() {
      const out = [];
      while (p.replies.length) out.push(...p.replies.shift());
      return Uint8Array.from(out);
    },
  };
  return p;
}

if (typeof module !== 'undefined') module.exports = { makeFakePrinter };
if (typeof window !== 'undefined') window.makeFakePrinter = makeFakePrinter;
