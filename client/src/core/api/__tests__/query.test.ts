import { MutationObserver } from '@tanstack/react-query';
import { describe, expect, it, vi } from 'vitest';
import { ApiRequestError } from '../client';
import { courseKeys, createQueryClient } from '../query';

const failing = (status: number) =>
  vi.fn(async () => {
    throw new ApiRequestError(status, 'X', 'Falló.');
  });

describe('política de pedidos', () => {
  it.each([400, 401, 404, 409, 429, 200])('un %i no se reintenta', async (status) => {
    const queryFn = failing(status);
    await expect(
      createQueryClient().fetchQuery({ queryKey: ['x'], queryFn, retryDelay: 0 }),
    ).rejects.toThrow('Falló.');
    expect(queryFn).toHaveBeenCalledTimes(1);
  });

  it.each([0, 500, 503])('sin red o con 5xx (%i) se reintenta dos veces', async (status) => {
    const queryFn = failing(status);
    await expect(
      createQueryClient().fetchQuery({ queryKey: ['x'], queryFn, retryDelay: 0 }),
    ).rejects.toThrow('Falló.');
    expect(queryFn).toHaveBeenCalledTimes(3);
  });

  it('una escritura no se reintenta, ni siquiera con un 500', async () => {
    const mutationFn = failing(500);
    const mutation = new MutationObserver(createQueryClient(), { mutationFn });
    await expect(mutation.mutate()).rejects.toThrow('Falló.');
    expect(mutationFn).toHaveBeenCalledTimes(1);
  });

  it('todo lo de un curso cuelga de una sola clave', () => {
    expect(courseKeys.list(false)).toEqual(['courses', 'list', 'active']);
    expect(courseKeys.list(true)).toEqual(['courses', 'list', 'archived']);
    expect(courseKeys.detail('abc')).toEqual(['courses', 'detail', 'abc']);
  });
});
