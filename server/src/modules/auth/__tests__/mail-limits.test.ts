import { beforeEach, describe, expect, it } from 'vitest';
import { resetTables } from '../../../test/helpers';
import { ana, login, mailbox, post, register, testApp } from './http';

let mail: ReturnType<typeof mailbox>;
let app: ReturnType<typeof testApp>;

beforeEach(async () => {
  await resetTables();
  mail = mailbox();
  app = testApp({ mailer: mail.mailer });
});

const tagged = (tag: string) => ({ ...ana, email: `ana+${tag}@example.test` });

describe('mails a una misma casilla con etiquetas +', () => {
  it('el registro cuenta todas juntas y las cuentas siguen siendo distintas', async () => {
    const ids = new Set<string>();
    for (const body of [ana, tagged('1'), tagged('2'), tagged('3'), tagged('4')]) {
      const res = await register(app, body);
      expect(res.status).toBe(201);
      ids.add(res.body.data.user.id);
    }
    expect(ids.size).toBe(5);
    expect((await register(app, tagged('5'))).status).toBe(429);
    expect((await register(app, { ...ana, email: 'berta@example.test' })).status).toBe(201);
    expect((await login(app, { email: tagged('1').email, password: ana.password })).status).toBe(
      200,
    );
  });

  it('pedir el link de recuperación, también', async () => {
    const forgot = (email: string) => post(app, 'forgot-password', { email });
    for (const email of [ana.email, ...['1', '2', '3', '4'].map((tag) => tagged(tag).email)]) {
      expect((await forgot(email)).status).toBe(204);
    }
    expect((await forgot(tagged('a+b').email)).status).toBe(429);
    expect((await forgot(ana.email.toUpperCase())).status).toBe(429);
    expect((await forgot('berta@example.test')).status).toBe(204);
  });

  it('y el reenvío, aunque sean cuentas distintas', async () => {
    const tokens: string[] = [];
    for (const body of [ana, tagged('1'), { ...ana, email: 'berta@example.test' }]) {
      tokens.push((await register(app, body)).body.data.accessToken);
    }
    const resend = (index: number) =>
      post(app, 'resend-verification').set('Authorization', `Bearer ${tokens[index]}`);
    for (let i = 0; i < 5; i++) expect((await resend(i % 2)).status).toBe(204);
    const sent = mail.sent.length;
    expect((await resend(0)).status).toBe(429);
    expect((await resend(1)).status).toBe(429);
    expect(mail.sent).toHaveLength(sent);
    expect((await resend(2)).status).toBe(204);
  });
});
