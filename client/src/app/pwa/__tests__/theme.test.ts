import { afterEach, describe, expect, it } from 'vitest';
import boot from '../../../../public/theme-boot.js?raw';
import { followThemeColor } from '../themeColor';

const root = document.documentElement;

afterEach(() => {
  localStorage.clear();
  delete root.dataset.theme;
  document.head.innerHTML = '';
});

describe('theme-boot.js', () => {
  it.each([
    ['dark', 'dark'],
    ['light', 'light'],
    [null, 'light'],
    ['otro', 'light'],
  ])('con %s guardado arranca en %s', (stored, theme) => {
    if (stored) localStorage.setItem('gestora.theme', stored);
    new Function(boot)();
    expect(root.dataset.theme).toBe(theme);
  });
});

describe('followThemeColor', () => {
  it('pone en theme-color el color de la hoja del tema, y lo sigue', async () => {
    document.head.innerHTML = `
      <meta name="theme-color" content="#ffffff" />
      <style>
        [data-theme='light'] { --sheet: #fefcf9; }
        [data-theme='dark'] { --sheet: #1e1a18; }
      </style>`;
    const meta = () => document.querySelector('meta[name="theme-color"]')!;
    root.dataset.theme = 'light';
    const stop = followThemeColor();
    expect(meta()).toHaveAttribute('content', '#fefcf9');

    root.dataset.theme = 'dark';
    await Promise.resolve();
    expect(meta()).toHaveAttribute('content', '#1e1a18');
    stop();
  });
});
