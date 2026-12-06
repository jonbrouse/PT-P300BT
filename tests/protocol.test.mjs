import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { packbits, unpackbits, bitmapToLines, buildJob, parseStatus, Printer, cmd, printableDots } from '../js/protocol.js';

const { makeFakePrinter } = createRequire(import.meta.url)('./fake-printer.cjs');

// Transport wired to a fake printer.
function fakeTransport(printer) {
  let inbox = new Uint8Array(0);
  return {
    writes: 0,
    async write(b) { this.writes++; printer.feed(b); },
    async read(n) {
      const more = printer.take();
      const m = new Uint8Array(inbox.length + more.length);
      m.set(inbox); m.set(more, inbox.length);
      inbox = m;
      const out = inbox.slice(0, n);
      inbox = inbox.slice(out.length);
      return out;
    },
    async clearInput() { printer.take(); inbox = new Uint8Array(0); },
  };
}

test('packbits round-trips random and patterned data', () => {
  const cases = [
    new Uint8Array(16),
    new Uint8Array(16).fill(0xff),
    Uint8Array.from([1, 2, 3, 4, 4, 4, 4, 5, 6, 6, 7, 8, 9, 9, 9, 9]),
    Uint8Array.from({ length: 300 }, (_, i) => (i * 7) & 0xff),
    Uint8Array.from({ length: 300 }, () => 0xaa),
  ];
  for (let k = 0; k < 500; k++) cases.push(Uint8Array.from({ length: 1 + (k % 40) }, () => (Math.random() < 0.5 ? 0 : Math.random() * 256) | 0));
  for (const c of cases) assert.deepEqual(unpackbits(packbits(c)), c);
  assert.deepEqual([...packbits(new Uint8Array(16))], [0xf1, 0x00]); // 16 zeros -> one run
});

test('bitmap is centred on the 128-dot head, MSB first', () => {
  const H = 64, W = 3;
  const bits = new Uint8Array(W * H);
  bits[0 * W + 0] = 1; // top-left dot
  bits[(H - 1) * W + 2] = 1; // bottom-right dot
  const lines = bitmapToLines({ width: W, height: H, bits });
  assert.equal(lines.length, 3);
  assert.equal(lines[0][4], 0x80); // dot 32 -> byte 4, MSB
  assert.ok(lines[1].every((b) => b === 0));
  assert.equal(lines[2][11], 0x01); // dot 95 -> byte 11, LSB
});

test('printable band per tape width', () => {
  assert.deepEqual([12, 9, 6, 3.5].map(printableDots), [64, 48, 32, 19]);
});

test('job header has the expected command bytes', () => {
  const lines = [new Uint8Array(16), Uint8Array.from({ length: 16 }, (_, i) => i)];
  const job = buildJob(lines, { mediaType: 0x01, widthMm: 12, margin: 14 });
  assert.equal(job[0].length, 64);
  assert.deepEqual([...job[1]], [0x1b, 0x40]);
  assert.deepEqual([...job[2]], [0x1b, 0x69, 0x61, 0x01]);
  assert.deepEqual([...job[3]], [0x1b, 0x69, 0x7a, 0xc4, 0x01, 12, 0, 2, 0, 0, 0, 0, 0]);
  assert.deepEqual([...job[6]], [0x1b, 0x69, 0x64, 14, 0]);
  assert.deepEqual([...job[8]], [0x5a]);
  assert.equal(job[9][0], 0x47);
  assert.deepEqual([...job.at(-1)], [0x1a]);
  assert.deepEqual([...cmd.mode({ cutMark: true })], [0x1b, 0x69, 0x4d, 0x40]);
});

test('status parsing', () => {
  const p = makeFakePrinter({ widthMm: 9, errorBits: 0x0010 });
  p.feed(cmd.statusRequest());
  const s = parseStatus(p.take());
  assert.equal(s.model, 'PT-P300BT');
  assert.equal(s.widthMm, 9);
  assert.deepEqual(s.errors, ['Cover open']);
  assert.equal(s.ready, false);
  assert.equal(s.tapeColor, 'White');
  assert.equal(s.textColor, 'Black');
});

test('full print job round-trips through a simulated printer', async () => {
  const fp = makeFakePrinter();
  const t = fakeTransport(fp);
  const W = 200, H = 64;
  const bits = Uint8Array.from({ length: W * H }, (_, i) => ((i % W) * (Math.floor(i / W) + 3)) % 7 === 0 ? 1 : 0);
  const done = await new Printer(t).print({ width: W, height: H, bits });
  assert.equal(done.statusType, 0x01);
  assert.equal(fp.jobs.length, 1);
  const job = fp.jobs[0];
  assert.equal(job.info.rasterLines, W);
  assert.equal(job.lines.length, W);
  assert.equal(job.advanced, 0x08);
  // Decode the printed dots and compare with what we sent.
  for (let x = 0; x < W; x++) {
    for (let y = 0; y < H; y++) {
      const dot = 32 + y;
      const on = (job.lines[x][dot >> 3] >> (7 - (dot & 7))) & 1;
      assert.equal(on, bits[y * W + x], `dot x=${x} y=${y}`);
    }
  }
  assert.ok(t.writes < W / 4, `writes are batched (${t.writes})`);
});

test('refuses to print when the printer reports an error', async () => {
  const fp = makeFakePrinter({ errorBits: 0x0001 });
  await assert.rejects(new Printer(fakeTransport(fp)).print({ width: 1, height: 64, bits: new Uint8Array(64) }), /No media/);
  assert.equal(fp.jobs.length, 0);
});
