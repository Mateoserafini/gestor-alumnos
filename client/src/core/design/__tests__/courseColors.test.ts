import { describe, expect, it } from 'vitest';
import { COURSE_COLORS } from '../courseColors';

function luminance(hex: string) {
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string) {
  const [low = 0, high = 0] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (high + 0.05) / (low + 0.05);
}

describe('paleta de cursos', () => {
  it('tiene entre 10 y 12 colores distintos, guardables como #RRGGBB', () => {
    expect(COURSE_COLORS.length).toBeGreaterThanOrEqual(10);
    expect(COURSE_COLORS.length).toBeLessThanOrEqual(12);
    expect(new Set(COURSE_COLORS.map((c) => c.value)).size).toBe(COURSE_COLORS.length);
    for (const color of COURSE_COLORS) expect(color.value).toMatch(/^#[0-9a-f]{6}$/);
  });

  it.each(COURSE_COLORS)('$name se lee (AA) en claro y en oscuro', (color) => {
    expect(contrast(color.value, color.ink)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(color.darkValue, color.darkInk)).toBeGreaterThanOrEqual(4.5);
  });
});
