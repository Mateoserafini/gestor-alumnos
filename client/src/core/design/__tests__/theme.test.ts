import { afterEach, describe, expect, it } from 'vitest';
import { applyStoredTheme, THEME_STORAGE_KEY } from '../theme';

afterEach(() => localStorage.clear());

describe('tema guardado', () => {
  it('sin nada guardado es claro', () => {
    applyStoredTheme();
    expect(document.documentElement.dataset.theme).toBe('light');
  });

  it('respeta el oscuro guardado', () => {
    localStorage.setItem(THEME_STORAGE_KEY, 'dark');
    applyStoredTheme();
    expect(document.documentElement.dataset.theme).toBe('dark');
  });
});
