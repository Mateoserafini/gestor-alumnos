import { afterEach, describe, expect, it, vi } from 'vitest';
import { logError } from '../log-error';

afterEach(() => vi.restoreAllMocks());

describe('logError', () => {
  it('registra el diagnóstico sin mensajes, parámetros ni valores', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const cause = Object.assign(new Error('Key (first_name)=(Nombrefalso) already exists.'), {
      code: '23505',
      constraint: 'students_example_unique',
      table: 'students',
      detail: 'Key (first_name)=(Nombrefalso) already exists.',
    });
    const error = new Error('Failed query: insert\nparams: Apellidofalso,\n    at Nombrefalso', {
      cause,
    });

    logError('http.unhandled_error', error);

    expect(spy).toHaveBeenCalledTimes(1);
    const line = String(spy.mock.calls[0]?.[0]);
    expect(line).not.toMatch(/Nombrefalso|Apellidofalso/);
    expect(JSON.parse(line)).toMatchObject({
      event: 'http.unhandled_error',
      errors: [
        { name: 'Error' },
        { code: '23505', constraint: 'students_example_unique', table: 'students' },
      ],
    });
    expect(line).toContain('log-error.test.ts');
  });
});
