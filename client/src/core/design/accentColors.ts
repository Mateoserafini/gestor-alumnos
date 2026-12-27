/**
 * Colores principales que se pueden elegir. `value` es lo que se guarda en la cuenta (#RRGGBB;
 * nulo: el de la app). De cada uno cuentan el tono y la intensidad: la luminosidad de cada tema la
 * fija `index.css`, y así todos cumplen AA (ver la prueba).
 */

/** La `--accent-seed` de `index.css`, para poder mostrar el color de la app habiendo otro puesto. */
export const DEFAULT_ACCENT_SEED = 'oklch(58% 0.165 33)';

export const ACCENT_COLORS: readonly { name: string; value: string | null }[] = [
  { name: 'Coral', value: null },
  { name: 'Frambuesa', value: '#c64472' },
  { name: 'Ciruela', value: '#ad51a7' },
  { name: 'Violeta', value: '#8460d2' },
  { name: 'Azul', value: '#3778d7' },
  { name: 'Petróleo', value: '#1488a2' },
];
