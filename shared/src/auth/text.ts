/** Mensaje de un texto con caracteres que no se ven o que cambian cómo se lee. */
export const TEXT_NOT_ALLOWED = 'El texto tiene caracteres no permitidos.';

/**
 * Control (`Cc`), formato (`Cf`: invisibles y los que invierten la dirección del texto), separadores
 * de línea y de párrafo, y mitades sueltas de un par. Tildes, ñ, apóstrofos y guiones pasan.
 */
const HIDDEN_CHARACTERS = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\p{Cs}]/u;

export const isVisibleText = (value: string) => !HIDDEN_CHARACTERS.test(value);

/**
 * El unidor de ancho cero entre dos pictogramas arma un emoji (👩‍🏫), con el tono de piel o el
 * selector de variación del primero si los tiene. En cualquier otro lado no se ve.
 */
const EMOJI_JOINER =
  /(?<=\p{Extended_Pictographic}[\p{Emoji_Modifier}\uFE0F]?)\u200D(?=\p{Extended_Pictographic})/gu;

/** Lo mismo para un texto de varias líneas: además admite saltos de línea, tabulaciones y emoji. */
export const isVisibleMultilineText = (value: string) =>
  isVisibleText(value.replace(EMOJI_JOINER, '').replace(/[\n\t]/g, ''));
