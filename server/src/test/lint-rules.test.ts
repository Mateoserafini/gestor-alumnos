import { fileURLToPath } from 'node:url';
import { ESLint } from 'eslint';
import { describe, expect, it } from 'vitest';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const eslint = new ESLint({ cwd: root });
const NO_ANSWER = 'No respondas a mano: devolvé los datos desde un endpoint().';

/** Lo que marca la regla de sintaxis en ese código, como si fuera de un módulo. */
async function violations(code: string): Promise<string[]> {
  const [result] = await eslint.lintText(code, {
    filePath: `${root}server/src/modules/me/bad.ts`,
  });
  return result!.messages
    .filter((message) => message.ruleId === 'no-restricted-syntax')
    .map((message) => message.message);
}

const inHandler = (body: string) =>
  `export const bad = ({ res, other }: never, code: never) => {\n${body}\n};\n`;

describe('ESLint: no se responde a mano', { timeout: 30_000 }, () => {
  it.each([
    'res.end();',
    "res['end']();",
    'res[`end`]();',
    'res[code]();',
    "res.status(200)['json']({});",
    'const { end } = res; end.call(res);',
    'const { json: answer } = res.status(200); answer.call(res, {});',
    'let end; ({ end } = res); end.call(res);',
  ])('marca %s', async (body) => {
    expect(await violations(inHandler(body))).toContain(NO_ANSWER);
  });

  it.each([
    'export const bad = ({ res: { end } }: never) => end;',
    'export const bad = (_req: never, { end }: never) => end;',
    'export function bad(_req: never, { json: answer }: never) { return answer; }',
  ])('marca el res desarmado en los parámetros: %s', async (code) => {
    expect(await violations(`${code}\n`)).toContain(NO_ANSWER);
  });

  it('no molesta a lo que no responde', async () => {
    const body = "res.cookie('a', 'b'); const { end } = other; return end;";
    expect(await violations(inHandler(body))).toEqual([]);
  });
});
