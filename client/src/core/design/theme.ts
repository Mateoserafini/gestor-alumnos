export const THEME_STORAGE_KEY = 'gestora.theme';

/** Aplica el tema guardado en este dispositivo; sin nada guardado, claro. */
export function applyStoredTheme() {
  document.documentElement.dataset.theme =
    localStorage.getItem(THEME_STORAGE_KEY) === 'dark' ? 'dark' : 'light';
}
