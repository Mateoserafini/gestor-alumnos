export const THEMES = ['light', 'dark'] as const;
export type Theme = (typeof THEMES)[number];

export const EMAIL_MAX_LENGTH = 255;
export const USER_NAME_MAX_LENGTH = 120;
export const PASSWORD_MIN_LENGTH = 8;
/** bcrypt ignora lo que pasa de 72 bytes. */
export const PASSWORD_MAX_BYTES = 72;
