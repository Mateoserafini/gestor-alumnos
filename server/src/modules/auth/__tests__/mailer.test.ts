import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createResendMailer,
  MailerError,
  mailerFor,
  passwordResetEmail,
  verificationEmail,
} from '../mailer';

const MESSAGE = {
  to: 'ana@example.test',
  subject: 'Asunto',
  html: '<p>hola</p>',
  text: 'hola',
  link: 'https://app.example.test/verify-email#token=secreto',
};
const ok = () => new Response(JSON.stringify({ id: 'mail-1' }), { status: 200 });

afterEach(() => vi.restoreAllMocks());

describe('Resend', () => {
  it('manda el mail por HTTP con la clave, a nombre de la app', async () => {
    const fetch = vi.fn(async () => ok());
    const send = createResendMailer({ apiKey: 're_clave', from: 'no-reply@example.test', fetch });
    await send(MESSAGE);
    const [url, init] = fetch.mock.calls[0]! as unknown as [string, RequestInit];
    expect(url).toBe('https://api.resend.com/emails');
    expect(init.method).toBe('POST');
    expect(init.headers).toEqual({
      Authorization: 'Bearer re_clave',
      'Content-Type': 'application/json',
    });
    expect(JSON.parse(String(init.body))).toEqual({
      from: 'Gestora de Alumnos <no-reply@example.test>',
      to: ['ana@example.test'],
      subject: 'Asunto',
      html: '<p>hola</p>',
      text: 'hola',
    });
  });

  it('respeta un remitente que ya trae nombre', async () => {
    const fetch = vi.fn(async () => ok());
    const from = 'Otro Nombre <no-reply@example.test>';
    await createResendMailer({ apiKey: 'k', from, fetch })(MESSAGE);
    const [, init] = fetch.mock.calls[0]! as unknown as [string, RequestInit];
    expect(JSON.parse(String(init.body)).from).toBe(from);
  });

  it.each([
    ['un 422', async () => new Response('{"message":"re_clave"}', { status: 422 })],
    ['una respuesta rara', async () => new Response('<html>', { status: 200 })],
    ['sin red', async () => Promise.reject(new TypeError('re_clave'))],
  ])('ante %s falla sin repetir la clave ni el link', async (_case, respond) => {
    const send = createResendMailer({ apiKey: 're_clave', from: 'a@example.test', fetch: respond });
    const error = await send(MESSAGE).catch((cause: unknown) => cause);
    expect(error).toBeInstanceOf(MailerError);
    expect((error as Error).message).not.toMatch(/re_clave|secreto/);
  });

  it('no espera para siempre', async () => {
    const hanging: typeof fetch = (_url, init) =>
      new Promise((_resolve, reject) => {
        init!.signal!.addEventListener('abort', () => reject(init!.signal!.reason));
      });
    const send = createResendMailer({
      apiKey: 'k',
      from: 'a@example.test',
      fetch: hanging,
      timeoutMs: 20,
    });
    await expect(send(MESSAGE)).rejects.toBeInstanceOf(MailerError);
  });
});

describe('qué mailer se usa', () => {
  const full = { RESEND_API_KEY: 're_clave', MAIL_FROM: 'a@example.test' };

  it.each([{}, { RESEND_API_KEY: 're_clave' }, { MAIL_FROM: 'a@example.test' }])(
    'en producción, con %o no hay mails',
    (env) => {
      expect(mailerFor(env, true)).toBeNull();
    },
  );

  it('en local sin clave imprime el link en la consola y nada más', async () => {
    const written: unknown[][] = [];
    for (const method of ['log', 'info', 'warn', 'error'] as const) {
      vi.spyOn(console, method).mockImplementation((...args) => void written.push(args));
    }
    const fetch = vi.spyOn(globalThis, 'fetch');
    await mailerFor({}, false)!(MESSAGE);
    expect(written).toEqual([[MESSAGE.link]]);
    expect(fetch).not.toHaveBeenCalled();
  });

  it.each([true, false])('con clave y remitente usa Resend (producción: %s)', async (production) => {
    const fetch = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => ok());
    await mailerFor(full, production)!(MESSAGE);
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});

describe('textos', () => {
  const user = { email: 'ana@example.test', name: 'Ana <script> & "co"' };
  const link = 'https://app.example.test/x#token=a&b="c"';

  it.each([
    ['verificación', verificationEmail, '1 hora'],
    ['recuperación', passwordResetEmail, '30 minutos'],
  ])('el de %s va en HTML y texto, sin el nombre y con el link escapado', (_case, build, expires) => {
    const message = build(user, link);
    expect(message.to).toBe(user.email);
    expect(message.link).toBe(link);
    expect(message.subject).toContain('Gestora de Alumnos');
    expect(message.text).toContain(link);
    expect(message.text).toContain(expires);
    expect(message.html).toContain(expires);
    // El nombre es texto libre de quien se registró, quizá con el email de otra persona.
    for (const part of [message.subject, message.html, message.text]) {
      expect(part).not.toContain('Ana');
      expect(part).not.toContain('<script>');
    }
    expect(message.html).toContain(
      'href="https://app.example.test/x#token=a&amp;b=&quot;c&quot;"',
    );
  });

  it('el de verificación avisa que se va a pedir la contraseña y qué hacer si no fue ella', () => {
    const { text, html } = verificationEmail(user, link);
    for (const part of [text, html]) {
      expect(part).toContain('la contraseña que elegiste al crear la cuenta');
      expect(part).toContain('Si no creaste la cuenta');
      expect(part).toContain('No creé esta cuenta u olvidé la contraseña');
    }
  });
});
