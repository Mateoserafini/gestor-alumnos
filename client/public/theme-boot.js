// Pone el tema guardado antes del primer pintado. Es un archivo aparte porque la CSP no admite
// scripts en línea; la clave es THEME_STORAGE_KEY (src/core/design/theme.ts).
try {
  document.documentElement.dataset.theme =
    localStorage.getItem('gestora.theme') === 'dark' ? 'dark' : 'light';
} catch {}
