import { describe, expect, it } from 'vitest';
import { returnPath } from '../returnPath';

describe('returnPath', () => {
  it.each(['/', '/courses/abc', '/courses/abc?archived=true#x'])('acepta %s', (from) => {
    expect(returnPath({ from })).toBe(from);
  });

  it.each([
    'https://evil.example',
    '//evil.example',
    '/\\evil.example',
    '/.//evil.example',
    '/\t/evil.example',
    'courses',
    'javascript:alert(1)',
    '/login',
    '/register?x=1',
  ])('manda a la portada ante %j', (from) => {
    expect(returnPath({ from })).toBe('/');
  });

  it.each([null, undefined, 'texto', { from: 3 }])('ignora el estado %j', (state) => {
    expect(returnPath(state)).toBe('/');
  });
});
