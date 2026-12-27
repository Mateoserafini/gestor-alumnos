import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ACCENT_COLORS, DEFAULT_ACCENT_SEED } from '../accentColors';

/*
 * El contraste de cada color principal, calculado con los tokens de `index.css`: de la elegida solo
 * cuentan el tono y la intensidad; la luminosidad de cada tema la fijan ellos.
 */

// Se lee del disco: Vitest no procesa CSS y un `import` vendría vacío.
const css = readFileSync('src/index.css', 'utf8');

/** sRGB lineal, de 0 a 1. */
type Rgb = [number, number, number];
type Oklch = [l: number, c: number, h: number];

const clip = (value: number) => Math.min(1, Math.max(0, value));

function oklabToRgb(l: number, a: number, b: number): Rgb {
  const long = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const medium = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const short = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
  // Fuera de sRGB el navegador recorta: acá igual.
  return [
    clip(4.0767416621 * long - 3.3077115913 * medium + 0.2309699292 * short),
    clip(-1.2684380046 * long + 2.6097574011 * medium - 0.3413193965 * short),
    clip(-0.0041960863 * long - 0.7034186147 * medium + 1.707614701 * short),
  ];
}

function rgbToOklab([r, g, b]: Rgb): [number, number, number] {
  const long = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const medium = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const short = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * long + 0.793617785 * medium - 0.0040720468 * short,
    1.9779984951 * long - 2.428592205 * medium + 0.4505937099 * short,
    0.0259040371 * long + 0.7827717662 * medium - 0.808675766 * short,
  ];
}

const fromOklch = ([l, c, h]: Oklch) =>
  oklabToRgb(l, c * Math.cos((h * Math.PI) / 180), c * Math.sin((h * Math.PI) / 180));

/** Tono e intensidad de la semilla: `#rrggbb` u `oklch()`. */
function seedOklch(seed: string): Oklch {
  const written = /^oklch\(([\d.]+)% ([\d.]+) ([\d.]+)\)$/.exec(seed);
  if (written) return [Number(written[1]) / 100, Number(written[2]), Number(written[3])];
  const linear = [1, 3, 5].map((i) => {
    const c = parseInt(seed.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as Rgb;
  const [l, a, b] = rgbToOklab(linear);
  return [l, Math.hypot(a, b), ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360];
}

function contrast(a: Rgb, b: Rgb) {
  const luminance = ([r, g, blue]: Rgb) => 0.2126 * r + 0.7152 * g + 0.0722 * blue;
  const [low = 0, high = 0] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (high + 0.05) / (low + 0.05);
}

function block(selector: string) {
  const start = css.indexOf(`${selector} {`);
  expect(start, `falta el bloque ${selector} en index.css`).toBeGreaterThanOrEqual(0);
  return css.slice(start, css.indexOf('}', start));
}

function match(source: string, pattern: RegExp) {
  const found = pattern.exec(source);
  expect(found, `index.css cambió de forma: ${pattern}`).not.toBeNull();
  return found!.slice(1).map(Number);
}

/** Los colores que quedan en pantalla con esa semilla y ese tema. */
function tokens(theme: 'light' | 'dark', seed: string) {
  const rules = block(`[data-theme='${theme}']`);
  const fixed = (name: string) => {
    const [l = 0, c = 0, h = 0] = match(
      rules,
      new RegExp(`--${name}: oklch\\(([\\d.]+)% ([\\d.]+) ([\\d.]+)\\);`),
    );
    return fromOklch([l / 100, c, h]);
  };
  const [, c, h] = seedOklch(seed);
  const derived = (name: string) => {
    const [l = 0, max = 0] = match(
      rules,
      new RegExp(
        `--${name}: oklch\\(from var\\(--accent-seed\\) ([\\d.]+) min\\(c, ([\\d.]+)\\) h\\);`,
      ),
    );
    return fromOklch([l, Math.min(c, max), h]);
  };
  const accent = derived('accent');
  const sheet = fixed('sheet');
  const [share = 0] = match(
    rules,
    /--accent-soft: color-mix\(in oklab, var\(--accent\) ([\d.]+)%, var\(--sheet\)\);/,
  );
  const [from, to] = [rgbToOklab(accent), rgbToOklab(sheet)];
  const mix = (i: 0 | 1 | 2) => (from[i] * share) / 100 + to[i] * (1 - share / 100);
  return {
    accent,
    'accent-hover': derived('accent-hover'),
    'accent-soft': oklabToRgb(mix(0), mix(1), mix(2)),
    'accent-ink': fixed('accent-ink'),
    paper: fixed('paper'),
    'paper-2': fixed('paper-2'),
    'paper-3': fixed('paper-3'),
    sheet,
    ink: fixed('ink'),
    muted: fixed('muted'),
    fail: fixed('fail'),
  };
}

type Token = keyof ReturnType<typeof tokens>;

/** [qué se mira, color, fondo, mínimo AA]. */
const PAIRS: [string, Token, Token, number][] = [
  ['texto del botón', 'accent-ink', 'accent', 4.5],
  ['texto del botón con el mouse encima', 'accent-ink', 'accent-hover', 4.5],
  ['enlace sobre el fondo', 'accent', 'paper', 4.5],
  ['enlace sobre una hoja', 'accent', 'sheet', 4.5],
  ['fila elegida: texto', 'ink', 'accent-soft', 4.5],
  ['fila elegida: rótulos', 'muted', 'accent-soft', 4.5],
  ['fila elegida: sin guardar', 'fail', 'accent-soft', 4.5],
  ['foco sobre el fondo', 'accent', 'paper', 3],
  ['foco sobre una hoja', 'accent', 'sheet', 3],
  ['foco sobre un hueco', 'accent', 'paper-2', 3],
  ['foco sobre hover', 'accent', 'paper-3', 3],
  ['foco sobre la fila elegida', 'accent', 'accent-soft', 3],
];

describe('color principal', () => {
  it('el primero es el de la app y se guarda como nulo; los demás, #rrggbb distintos', () => {
    const [app, ...rest] = ACCENT_COLORS;
    expect(app).toMatchObject({ name: 'Coral', value: null });
    expect(rest.length).toBeGreaterThanOrEqual(4);
    for (const color of rest) expect(color.value).toMatch(/^#[0-9a-f]{6}$/);
    expect(new Set(ACCENT_COLORS.map((color) => color.value)).size).toBe(ACCENT_COLORS.length);
    expect(new Set(ACCENT_COLORS.map((color) => color.name)).size).toBe(ACCENT_COLORS.length);
  });

  it('la muestra del color de la app es la semilla de index.css', () => {
    expect(css).toContain(`--accent-seed: ${DEFAULT_ACCENT_SEED};`);
  });

  describe.each(['light', 'dark'] as const)('en %s', (theme) => {
    it.each(ACCENT_COLORS)('$name cumple AA', ({ value }) => {
      const shown = tokens(theme, value ?? DEFAULT_ACCENT_SEED);
      for (const [what, color, background, minimum] of PAIRS) {
        expect(contrast(shown[color], shown[background]), what).toBeGreaterThanOrEqual(minimum);
      }
    });
  });
});
