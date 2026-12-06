# Cube Label Studio

A free, open, no-install label designer for the **Brother PT-P300BT (P-touch Cube)**.
It runs in your browser and prints straight to the printer over Bluetooth. No Brother app, driver, account or EULA is involved.

- Multi-line text with 8 bundled label-friendly fonts, any installed font, or your own `.ttf`/`.otf`
- Symbol & emoji picker (230+ arrows, warning signs, electrical, kitchen, home…) with search
- Emoji print as crisp black-and-white outlines (or shaded colour if you prefer)
- Auto-fit text to the tape, or set the size yourself; bold, italic, alignment, line spacing, condensed or wide
- Add a picture or logo (PNG/JPG/SVG) with dithering for photos
- Border, white-on-black, fixed label length, side margins
- Multiple copies in one run with dashed cut lines, so the leader tape is wasted only once
- The preview is the exact 1-bit dot pattern that gets printed, tinted to the loaded tape colour
- Reads tape width, type and colour, and errors (cover open, no tape…) from the printer
- Works offline after first load; settings are remembered

## Use it

You need **Chrome or Edge** (desktop or Android). Firefox and Safari don't support Web Serial.

1. Turn on the printer and **pair it in your OS Bluetooth settings**. It appears as `PT-P300BT…`; if asked for a PIN, try `0000`.
2. Open the app (see below) and click **Connect printer**, then pick the printer.
3. Design the label and press **Print** (or <kbd>Ctrl</kbd>+<kbd>Enter</kbd>).

Only one device can be connected to the printer at a time, so close the Brother app on your phone first.

### Option A: GitHub Pages (easiest)

In this repo on GitHub: **Settings → Pages → Build and deployment → Deploy from a branch → `main` / root**.
Then open `https://<your-user>.github.io/PT-P300BT/`.

### Option B: run locally

Web Serial only works on `https://` or `http://localhost`, not on `file://`.

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000.

### Platform notes

| OS | Notes |
| --- | --- |
| Windows / macOS | Pair in system settings, then **Connect printer**. Chrome talks to the printer's Bluetooth serial channel directly. |
| Linux | Pair with `bluetoothctl` (`pair`, `trust`). If the printer isn't listed, bind it with `sudo rfcomm bind 0 <MAC>` and pick `/dev/rfcomm0`. |
| Android | Chrome 117+. Pair in Android Bluetooth settings first. |

## Fonts

The PT-P300BT has no built-in fonts; every label is drawn by the app and sent as dots. These open-licence (SIL OFL) fonts ship in `fonts/` and load only when used:

| Font | Good for |
| --- | --- |
| Atkinson Hyperlegible (default) | Most legible at 3–9 mm text height |
| Archivo Black | Very heavy text that reads from across a room |
| Oswald, Roboto Condensed | Long text on short labels |
| Bebas Neue | All-caps headings (breaker panels, bins) |
| JetBrains Mono | Cables, serial numbers, IP addresses (0/O and 1/l are distinct) |
| Silkscreen | Pixel font that stays sharp at very small sizes |
| Caveat | Handwritten look for jars and gifts |
| Noto Sans Symbols 1 & 2, Noto Emoji | Symbol and emoji fallback for every font above |

To add another font, drop a `.woff2` in `fonts/` and add an entry to `BUNDLED` in `js/fonts.js` (or use **Load font…** for a one-off).

## How it works

| File | Purpose |
| --- | --- |
| `js/protocol.js` | Brother raster protocol: commands, PackBits compression, 32-byte status parsing, print job flow. No browser dependencies. |
| `js/transport.js` | Web Serial over Bluetooth RFCOMM (Serial Port Profile). |
| `js/render.js` | Text and images to a 1-bit bitmap, plus the preview. |
| `js/fonts.js` | Bundled font registry and lazy loading. |
| `js/symbols.js` | Symbol picker catalogue. |
| `js/app.js` | UI. |

The print head has 128 dots at 180 dpi; on 12 mm tape the middle 64 dots (≈9 mm) are printable. A job is:
`ESC @` (reset) → `ESC i a 1` (raster mode) → `ESC i z` (tape info + line count) → mode/margin/compression →
one `G` (PackBits-compressed) or `Z` (blank) per raster line → `0x1A` (print). The printer then sends 32-byte status
messages until it reports *printing completed*.

## Development

```bash
npm test               # protocol tests against a simulated printer (Node 18+)
node tests/e2e.mjs     # full UI flow in headless Chromium with a fake Bluetooth printer (needs playwright)
```

## Credits

Protocol details were cross-checked against [Ircama/PT-P300BT](https://github.com/Ircama/PT-P300BT) and Brother's public
*Raster Command Reference* for the PT-P7xx series. This project is an independent implementation and is not affiliated with Brother.
