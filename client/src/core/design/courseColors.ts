import type { CSSProperties } from 'react';

/**
 * Paleta de las carpetas. `value` es lo que se guarda en `courses.color` (#RRGGBB) y es el fondo
 * en tema claro; los otros tres son su texto y el par para el tema oscuro (contraste AA).
 */
export const COURSE_COLORS = [
  { name: 'Coral', value: '#ffbbad', ink: '#501f16', darkValue: '#65342b', darkInk: '#ffe7e0' },
  { name: 'Naranja', value: '#fdc28e', ink: '#4d2400', darkValue: '#62380c', darkInk: '#ffead7' },
  { name: 'Mostaza', value: '#f1d680', ink: '#402e00', darkValue: '#564100', darkInk: '#f7eed5' },
  { name: 'Lima', value: '#cee38f', ink: '#2b3600', darkValue: '#3e4a00', darkInk: '#ebf2d9' },
  { name: 'Verde', value: '#a2e1af', ink: '#003c17', darkValue: '#1e4f2c', darkInk: '#dff6e2' },
  { name: 'Menta', value: '#99e0cf', ink: '#003b30', darkValue: '#114f44', darkInk: '#daf6ee' },
  { name: 'Celeste', value: '#98dbf3', ink: '#003749', darkValue: '#114b5c', darkInk: '#daf4fd' },
  { name: 'Azul', value: '#b1d1ff', ink: '#193052', darkValue: '#2e4466', darkInk: '#e2f0ff' },
  { name: 'Lavanda', value: '#d3c6ff', ink: '#332850', darkValue: '#463c64', darkInk: '#efebff' },
  { name: 'Ciruela', value: '#f3bbe6', ink: '#471f3f', darkValue: '#5b3453', darkInk: '#fee6f8' },
  { name: 'Rosa', value: '#fabbcd', ink: '#4b202f', darkValue: '#5f3542', darkInk: '#ffe7ed' },
  { name: 'Arena', value: '#e2d9ce', ink: '#352f27', darkValue: '#49433b', darkInk: '#f1eee9' },
] as const;

/** Variables que consume la clase `course-face`. Un color fuera de la paleta usa el primero. */
export function courseFaceStyle(value: string): CSSProperties {
  const color = COURSE_COLORS.find((entry) => entry.value === value) ?? COURSE_COLORS[0];
  return {
    '--face': color.value,
    '--face-ink': color.ink,
    '--face-dark': color.darkValue,
    '--face-dark-ink': color.darkInk,
  } as CSSProperties;
}
