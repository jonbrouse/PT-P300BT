// Fonts bundled with the app (all SIL Open Font License, see fonts/licenses).
// They are registered at startup but only downloaded when first used.

const face = (file, weight = '400', style = 'normal') => ({ file, weight, style });

export const BUNDLED = [
  { family: 'Atkinson Hyperlegible', note: 'clearest at small sizes', faces: [
    face('AtkinsonHyperlegible-Regular.woff2'), face('AtkinsonHyperlegible-Bold.woff2', '700'),
    face('AtkinsonHyperlegible-Italic.woff2', '400', 'italic')] },
  { family: 'Archivo Black', note: 'extra heavy', faces: [face('ArchivoBlack-Regular.woff2')] },
  { family: 'Oswald', note: 'condensed, fits long text', faces: [face('Oswald-Variable.woff2', '200 700')] },
  { family: 'Roboto Condensed', note: 'condensed, neutral', faces: [
    face('RobotoCondensed-Variable.woff2', '100 900')] },
  { family: 'Bebas Neue', note: 'all-caps headings', faces: [face('BebasNeue-Regular.woff2')] },
  { family: 'JetBrains Mono', note: 'monospace for cables & serials', faces: [
    face('JetBrainsMono-Variable.woff2', '100 800')] },
  { family: 'Silkscreen', note: 'pixel font, crisp when tiny', faces: [
    face('Silkscreen-Regular.woff2'), face('Silkscreen-Bold.woff2', '700')] },
  { family: 'Caveat', note: 'handwritten', faces: [face('Caveat-Variable.woff2', '400 700')] },
];

// Used as fallbacks so symbols print whichever text font is picked.
export const SYMBOL_FONTS = [
  { family: 'Noto Sans Symbols 2', faces: [face('NotoSansSymbols2-Regular.woff2')] },
  { family: 'Noto Sans Symbols', faces: [face('NotoSansSymbols-Variable.woff2', '100 900')] },
];
export const SYMBOL_FAMILIES = SYMBOL_FONTS.map((f) => f.family);

// Black-and-white emoji: prints far more cleanly than colour emoji.
export const EMOJI_MONO = { family: 'Noto Emoji', faces: [face('NotoEmoji-Variable.woff2', '300 700')] };
export const EMOJI_COLOR_STACK = '"Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", "Twemoji Mozilla", sans-serif';

let registered = false;
export function registerBundledFonts(base = new URL('../fonts/', import.meta.url)) {
  if (registered || typeof FontFace === 'undefined') return;
  registered = true;
  for (const fam of [...BUNDLED, ...SYMBOL_FONTS, EMOJI_MONO]) {
    for (const f of fam.faces) {
      document.fonts.add(new FontFace(fam.family, `url(${new URL(f.file, base)}) format("woff2")`,
        { weight: f.weight, style: f.style, display: 'block' }));
    }
  }
}

// Load whatever the given text needs in the given font. Resolves to true if
// something new finished loading (so the caller should re-render).
export async function ensureFonts(o, text) {
  const isBundled = [...BUNDLED, ...SYMBOL_FONTS, EMOJI_MONO].some((f) => f.family === o.font);
  const wanted = [];
  const style = `${o.italic ? 'italic ' : ''}${o.bold ? 'bold ' : ''}`;
  if (isBundled) wanted.push(`${style}16px "${o.font}"`);
  if (/[^\u0000-ɏ]/.test(text)) for (const f of SYMBOL_FAMILIES) wanted.push(`16px "${f}"`);
  if (o.emojiStyle !== 'color' && /\p{Extended_Pictographic}/u.test(text)) wanted.push(`16px "${EMOJI_MONO.family}"`);
  const pending = wanted.filter((w) => !document.fonts.check(w, text || 'A'));
  if (!pending.length) return false;
  await Promise.all(pending.map((w) => document.fonts.load(w, text || 'A').catch(() => {})));
  return true;
}
