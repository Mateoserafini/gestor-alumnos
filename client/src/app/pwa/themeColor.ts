/**
 * El color de la barra del sistema (título en Windows, estado en el teléfono) es el de la hoja del
 * encabezado, y cambia con el tema. Devuelve cómo dejar de seguirlo.
 */
export function followThemeColor() {
  const root = document.documentElement;
  const meta = document.querySelector('meta[name="theme-color"]');
  const update = () => {
    const color = getComputedStyle(root).getPropertyValue('--sheet').trim();
    if (color) meta?.setAttribute('content', color);
  };
  update();
  const observer = new MutationObserver(update);
  observer.observe(root, { attributes: true, attributeFilter: ['data-theme'] });
  return () => observer.disconnect();
}
