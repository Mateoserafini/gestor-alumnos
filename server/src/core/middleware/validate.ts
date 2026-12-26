import { TEXT_NOT_ALLOWED } from '@gestora/shared/auth';
import { z, type ZodType } from 'zod';
import { AppError, NotFoundError } from '../errors/app-error';

/** Cada parámetro de la ruta, con lo que se responde si no es válido. Se revisan en orden. */
export type PathParams = Record<string, { schema: ZodType; error: () => Error }>;

/** Un id mal formado responde lo mismo que uno que no existe. */
export const idParam = { schema: z.uuid(), error: () => new NotFoundError() };

const invalid = (message: string, details: unknown[] = []) =>
  new AppError(400, 'VALIDATION_ERROR', message, details);

/** Sin recursión: un JSON muy anidado no puede desbordar la pila. */
function hasNullByte(input: unknown): boolean {
  const pending = [input];
  while (pending.length > 0) {
    const value = pending.pop();
    if (typeof value === 'string' && value.includes('\0')) return true;
    if (typeof value === 'object' && value !== null) {
      for (const child of Object.values(value)) pending.push(child);
    }
  }
  return false;
}

/** Body o query. Postgres no admite el byte nulo en ningún texto: se corta antes de llegar. */
export function parseInput<T extends ZodType>(schema: T, input: unknown): z.output<T> {
  if (hasNullByte(input)) throw invalid(TEXT_NOT_ALLOWED);
  const result = schema.safeParse(input);
  if (result.success) return result.data;
  // Solo campo y mensaje: el resto de lo que arma Zod es interno.
  const details = result.error.issues.map(({ path, message }) => ({ path, message }));
  throw invalid(details[0]?.message ?? 'Datos inválidos.', details);
}

export function parseParams(params: PathParams, input: Record<string, unknown>) {
  return Object.fromEntries(
    Object.entries(params).map(([name, { schema, error }]) => {
      const result = schema.safeParse(input[name]);
      if (!result.success) throw error();
      return [name, result.data];
    }),
  );
}
