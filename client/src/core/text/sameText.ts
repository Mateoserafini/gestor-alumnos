// Sin distinguir mayúsculas, tildes ni espacios de más; la ñ no es una n.
const collator = new Intl.Collator('es', { sensitivity: 'base' });
const clean = (text: string) => text.trim().replace(/\s+/g, ' ');

export const sameText = (a: string, b: string) => collator.compare(clean(a), clean(b)) === 0;
