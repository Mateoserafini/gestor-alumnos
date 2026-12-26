// Los logs no llevan datos personales (spec §5.3). El mensaje de un error puede citar valores (Drizzle
// pone los parámetros, Postgres la fila rechazada), así que nunca se registra: solo tipo, código,
// restricción, tabla y las líneas del stack.

const text = (value: unknown) => (typeof value === 'string' ? value : undefined);

/** Las líneas `at …` que siguen al mensaje; el encabezado del stack lo repite. */
function framesOf(stack: string, message: string): string | undefined {
  const start = message ? stack.indexOf(message) : -1;
  if (message && start < 0) return undefined;
  const frames = stack
    .slice(start < 0 ? 0 : start + message.length)
    .split('\n')
    .filter((line) => /^\s+at /.test(line));
  return frames.join('\n') || undefined;
}

/** Una línea JSON; `errors[0]` es el error y el resto sus causas. */
export function logError(event: string, err: unknown): void {
  const errors: object[] = [];
  const seen = new Set<unknown>();
  let current = err;
  while (typeof current === 'object' && current !== null && !seen.has(current)) {
    seen.add(current);
    const error = current as Record<string, unknown>;
    const stack = text(error.stack);
    errors.push({
      name: text(error.name),
      code: text(error.code),
      constraint: text(error.constraint),
      table: text(error.table),
      stack: stack && framesOf(stack, text(error.message) ?? ''),
    });
    current = error.cause;
  }
  console.error(JSON.stringify({ event, errors }));
}
