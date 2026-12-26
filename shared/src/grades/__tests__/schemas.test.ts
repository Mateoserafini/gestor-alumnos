import { describe, expect, it } from 'vitest';
import { gradeInputSchema } from '../index';

const MESSAGE = 'Cargá una nota entera de 1 a 10 o marcá "Ausente".';

describe('gradeInputSchema', () => {
  it.each([{ score: 1 }, { score: 7 }, { score: 10 }, { absent: true }])('admite %o', (body) => {
    expect(gradeInputSchema.parse(body)).toEqual(body);
  });

  it.each([
    {},
    { score: 8, absent: true },
    { score: 8, absent: false },
    { absent: false },
    { absent: 'true' },
    { score: 0 },
    { score: 11 },
    { score: 7.5 },
    { score: '7' },
    { score: null },
    null,
  ])('rechaza %o', (body) => {
    const result = gradeInputSchema.safeParse(body);
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toBe(MESSAGE);
  });
});
