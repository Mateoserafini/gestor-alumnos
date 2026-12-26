export const THEME_STORAGE_KEY = 'gestora.theme';

/**
 * Tema y color principal de la usuaria. El tema queda guardado para la próxima carga; sin usuaria,
 * vuelve el color de la app.
 */
export function applyUserTheme(user: { theme: string; accentColor: string | null } | null) {
  if (user) localStorage.setItem(THEME_STORAGE_KEY, user.theme);
  applyStoredTheme();
  const { style } = document.documentElement;
  if (user?.accentColor) style.setProperty('--accent-seed', user.accentColor);
  else style.removeProperty('--accent-seed');
}

/** Aplica el tema guardado en este dispositivo; sin nada guardado, claro. */
export function applyStoredTheme() {
  document.documentElement.dataset.theme =
    localStorage.getItem(THEME_STORAGE_KEY) === 'dark' ? 'dark' : 'light';
}
