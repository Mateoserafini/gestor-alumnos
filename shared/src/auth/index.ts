import { z } from 'zod';
import { isVisibleText, TEXT_NOT_ALLOWED } from './text';

export { TEXT_NOT_ALLOWED } from './text';

export const THEMES = ['light', 'dark'] as const;
export type Theme = (typeof THEMES)[number];

export const EMAIL_MAX_LENGTH = 255;
export const USER_NAME_MAX_LENGTH = 120;
export const PASSWORD_MIN_LENGTH = 8;
/** bcrypt ignora lo que pasa de 72 bytes. */
export const PASSWORD_MAX_BYTES = 72;
/** Lo que vive una cuenta demo. */
export const DEMO_HOURS = 24;

const INVALID_BODY = 'Datos inválidos.';
const NAME_REQUIRED = 'Ingresá tu nombre.';
const EMAIL_INVALID = 'Ingresá un email válido.';
const PASSWORD_REQUIRED = 'Ingresá tu contraseña.';

const name = z
  .string(NAME_REQUIRED)
  .trim()
  .min(1, NAME_REQUIRED)
  .max(USER_NAME_MAX_LENGTH, `El nombre admite hasta ${USER_NAME_MAX_LENGTH} caracteres.`)
  .refine(isVisibleText, TEXT_NOT_ALLOWED);

/** En minúsculas y sin espacios alrededor: así se guarda y así se busca. */
const email = z
  .string(EMAIL_INVALID)
  .trim()
  .toLowerCase()
  .pipe(z.email(EMAIL_INVALID).max(EMAIL_MAX_LENGTH, EMAIL_INVALID));

const password = z
  .string(PASSWORD_REQUIRED)
  .min(1, PASSWORD_REQUIRED)
  .refine(
    (value) => new TextEncoder().encode(value).length <= PASSWORD_MAX_BYTES,
    `La contraseña es demasiado larga (máximo ${PASSWORD_MAX_BYTES} bytes).`,
  );

const newPassword = password.min(
  PASSWORD_MIN_LENGTH,
  `La contraseña necesita al menos ${PASSWORD_MIN_LENGTH} caracteres.`,
);

export const registerInputSchema = z.object({ name, email, password: newPassword }, INVALID_BODY);

export const loginInputSchema = z.object({ email, password }, INVALID_BODY);

const LINK_INVALID = 'El link no es válido o venció. Pedí uno nuevo.';
/** El que viaja en el link del mail. */
const token = z.string(LINK_INVALID).min(1, LINK_INVALID).max(200, LINK_INVALID);

const GOOGLE_INVALID = 'No se pudo iniciar sesión con Google.';

/** El link solo no alcanza: también la contraseña de la cuenta. */
export const verifyEmailInputSchema = z.object({ token, password }, INVALID_BODY);
export const forgotPasswordInputSchema = z.object({ email }, INVALID_BODY);
export const resetPasswordInputSchema = z.object({ token, password: newPassword }, INVALID_BODY);
/** `credential` es el ID token que entrega Google Identity Services. */
export const googleSignInInputSchema = z.object(
  { credential: z.string(GOOGLE_INVALID).min(1, GOOGLE_INVALID).max(4096, GOOGLE_INVALID) },
  INVALID_BODY,
);

const ACCENT_COLOR_INVALID = 'El color tiene que ser del tipo #RRGGBB.';

/** Cambios parciales del perfil. `accentColor: null` vuelve al color de la app. */
export const updateMeInputSchema = z.object(
  {
    name: name.optional(),
    theme: z.enum(THEMES, 'Elegí un tema válido.').optional(),
    accentColor: z
      .string(ACCENT_COLOR_INVALID)
      .regex(/^#[0-9A-Fa-f]{6}$/, ACCENT_COLOR_INVALID)
      .nullable()
      .optional(),
  },
  INVALID_BODY,
);

export type RegisterInput = z.infer<typeof registerInputSchema>;
export type LoginInput = z.infer<typeof loginInputSchema>;
export type UpdateMeInput = z.infer<typeof updateMeInputSchema>;
export type VerifyEmailInput = z.infer<typeof verifyEmailInputSchema>;
export type ForgotPasswordInput = z.infer<typeof forgotPasswordInputSchema>;
export type ResetPasswordInput = z.infer<typeof resetPasswordInputSchema>;

/*
 * Respuestas de la API: lo que no figura acá no sale (spec S12). El client valida con los mismos
 * esquemas.
 */

export const publicUserSchema = z.object({
  id: z.uuid(),
  email: z.email(),
  name: z.string(),
  /** Sin verificar no se accede a cursos, alumnos ni notas. */
  emailVerified: z.boolean(),
  theme: z.enum(THEMES),
  /** Nulo: el color principal de la app. */
  accentColor: z.string().nullable(),
  /** Solo en una cuenta demo: cuándo se borra. */
  demoExpiresAt: z.iso.datetime().optional(),
});

/** `GET` y `PATCH /me`. */
export const userResponseSchema = z.object({
  data: z.object({ user: publicUserSchema }),
});

/** `register`, `login`, `demo` y `refresh`. El refresh token viaja solo en la cookie. */
export const authResponseSchema = z.object({
  data: z.object({ user: publicUserSchema, accessToken: z.string() }),
});

/** `GET /auth/config`: qué se puede usar en este servidor. */
export const authConfigResponseSchema = z.object({
  data: z.object({
    register: z.boolean(),
    passwordReset: z.boolean(),
    /** Nulo: sin ingreso con Google. `nonce` queda atado a este navegador. */
    google: z.object({ clientId: z.string(), nonce: z.string() }).nullable(),
  }),
});

export type AuthConfig = z.infer<typeof authConfigResponseSchema>['data'];
export type PublicUser = z.infer<typeof publicUserSchema>;
export type UserResponse = z.infer<typeof userResponseSchema>;
export type AuthResponse = z.infer<typeof authResponseSchema>;
