import { z } from 'zod';
import type { Env } from '../../config/env';

export interface MailMessage {
  to: string;
  subject: string;
  html: string;
  text: string;
  /** El link que lleva el mail: en local sin Resend es lo único que se muestra. */
  link: string;
}

/** Manda un mail. Se inyecta por `AppDeps.mailer`; en las pruebas es uno falso. */
export type Mailer = (message: MailMessage) => Promise<void>;

/** Su mensaje puede ir a los logs: nunca lleva la clave, el email ni el link. */
export class MailerError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'MailerError';
  }
}

const APP_NAME = 'Gestora de Alumnos';
const RESEND_URL = 'https://api.resend.com/emails';
/** El pedido espera al envío: en serverless no queda nada corriendo después de responder. */
const TIMEOUT_MS = 5000;

const resendResponseSchema = z.object({ id: z.string().min(1) });

/** La API HTTP de Resend con `fetch`, sin SDK. */
export function createResendMailer({
  apiKey,
  from,
  fetch: request = fetch,
  timeoutMs = TIMEOUT_MS,
}: {
  apiKey: string;
  from: string;
  fetch?: typeof fetch;
  timeoutMs?: number;
}): Mailer {
  const sender = from.includes('<') ? from : `${APP_NAME} <${from}>`;
  return async ({ to, subject, html, text }) => {
    let response: Response;
    try {
      response = await request(RESEND_URL, {
        method: 'POST',
        signal: AbortSignal.timeout(timeoutMs),
        headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ from: sender, to: [to], subject, html, text }),
      });
    } catch (err) {
      throw new MailerError(`No se pudo conectar con Resend (${(err as Error).name})`);
    }
    if (!response.ok) throw new MailerError(`Resend respondió ${response.status}`);
    // `text` y no `json`: en los módulos ESLint toma `.json()` como una respuesta escrita a mano.
    const body: unknown = await response.text().then(JSON.parse).catch(() => undefined);
    if (!resendResponseSchema.safeParse(body).success) {
      throw new MailerError('Resend devolvió una respuesta inesperada');
    }
  };
}

/**
 * Con clave y remitente, Resend. Sin ellos, en local el link sale por la consola del server y en
 * producción no hay mails (`null`): lo que depende de ellos responde 503.
 */
export function mailerFor(
  { RESEND_API_KEY, MAIL_FROM }: Pick<Env, 'RESEND_API_KEY' | 'MAIL_FROM'>,
  production: boolean,
): Mailer | null {
  if (RESEND_API_KEY && MAIL_FROM) {
    return createResendMailer({ apiKey: RESEND_API_KEY, from: MAIL_FROM });
  }
  return production ? null : async ({ link }) => console.log(link);
}

const HTML_ENTITIES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};
const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (char) => HTML_ENTITIES[char]!);

interface LinkEmail {
  subject: string;
  intro: string;
  action: string;
  outro: string[];
}

function linkEmail(
  { email, name }: { email: string; name: string },
  link: string,
  { subject, intro, action, outro }: LinkEmail,
): MailMessage {
  return {
    to: email,
    subject,
    link,
    text: [`Hola ${name}:`, '', intro, link, '', ...outro].join('\n'),
    html: [
      `<p>Hola ${escapeHtml(name)}:</p>`,
      `<p>${intro}</p>`,
      `<p><a href="${escapeHtml(link)}">${action}</a></p>`,
      `<p>Si el link no funciona, copiá esta dirección en el navegador:<br>${escapeHtml(link)}</p>`,
      ...outro.map((line) => `<p>${line}</p>`),
    ].join('\n'),
  };
}

export const verificationEmail = (user: { email: string; name: string }, link: string) =>
  linkEmail(user, link, {
    subject: `Verificá tu email en ${APP_NAME}`,
    intro: `Para empezar a usar ${APP_NAME}, verificá tu email abriendo este link:`,
    action: 'Verificar mi email',
    outro: [
      'El link vence en 1 hora y sirve una sola vez. Si venció, pedí otro desde la app.',
      'Si no creaste una cuenta, ignorá este mail.',
    ],
  });

export const passwordResetEmail = (user: { email: string; name: string }, link: string) =>
  linkEmail(user, link, {
    subject: `Cambiá tu contraseña de ${APP_NAME}`,
    intro: `Para elegir una contraseña nueva en ${APP_NAME}, abrí este link:`,
    action: 'Cambiar mi contraseña',
    outro: [
      'El link vence en 30 minutos y sirve una sola vez.',
      'Si no lo pediste, ignorá este mail: tu contraseña no cambia.',
    ],
  });
