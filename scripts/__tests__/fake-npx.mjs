// Un `npx` falso primero en el PATH: anota con qué se lo llamó y contesta lo que se le pida.
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';

export function fakeNpx({ stdout = '', stderr = '', status = 0 } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'gestora-npx-'));
  const calls = join(dir, 'calls.json');
  const script = [
    "const { appendFileSync, readFileSync } = require('node:fs');",
    "const input = readFileSync(0, 'utf8');",
    // Sin la variable, la clave no aparece en el JSON.
    'const demoPassword = process.env.DEMO_PASSWORD;',
    `appendFileSync(${JSON.stringify(calls)}, JSON.stringify({ args: process.argv.slice(2), input, demoPassword }) + '\\n');`,
    `process.stdout.write(${JSON.stringify(stdout)});`,
    `process.stderr.write(${JSON.stringify(stderr)});`,
    `process.exitCode = ${status};`,
  ].join('\n');
  writeFileSync(join(dir, 'fake.cjs'), script);
  writeFileSync(join(dir, 'npx.cmd'), '@node "%~dp0fake.cjs" %*\r\n');
  writeFileSync(join(dir, 'npx'), `#!/usr/bin/env node\nrequire(${JSON.stringify(join(dir, 'fake.cjs'))});\n`);
  chmodSync(join(dir, 'npx'), 0o755);
  const previous = process.env.PATH;
  process.env.PATH = `${dir}${delimiter}${previous}`;

  return {
    calls: () =>
      existsSync(calls)
        ? readFileSync(calls, 'utf8').trim().split('\n').map((line) => JSON.parse(line))
        : [],
    remove() {
      process.env.PATH = previous;
      rmSync(dir, { recursive: true, force: true });
    },
  };
}
