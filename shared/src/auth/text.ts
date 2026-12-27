/** Mensaje de un texto con caracteres que no se ven o que cambian cómo se lee. */
export const TEXT_NOT_ALLOWED = 'El texto tiene caracteres no permitidos.';

/**
 * Control (`Cc`), formato (`Cf`: invisibles y los que invierten la dirección del texto), separadores
 * de línea y de párrafo, y mitades sueltas de un par. Tildes, ñ, apóstrofos y guiones pasan.
 */
const HIDDEN_CHARACTERS = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\p{Cs}]/u;

export const isVisibleText = (value: string) => !HIDDEN_CHARACTERS.test(value);

/** Lo mismo para un texto de varias líneas: además admite saltos de línea y tabulaciones. */
export const isVisibleMultilineText = (value: string) => isVisibleText(value.replace(/[\n\t]/g, ''));
