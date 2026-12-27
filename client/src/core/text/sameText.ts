// Sin distinguir mayúsculas, tildes ni espacios de más; la ñ no es una n. El signo ° y el ordinal º
// se ven casi igual y cada teclado da uno: valen lo mismo.
const collator = new Intl.Collator('es', { sensitivity: 'base' });
const clean = (text: string) => text.trim().replace(/\s+/g, ' ').replace(/°/g, 'º');

export const sameText = (a: string, b: string) => collator.compare(clean(a), clean(b)) === 0;
