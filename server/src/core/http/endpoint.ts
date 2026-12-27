import type { Request, RequestHandler, Response } from 'express';
import { z, type ZodType } from 'zod';
import { AppError, INTERNAL_ERROR_MESSAGE } from '../errors/app-error';
import { parseInput, parseParams, type PathParams } from '../middleware/validate';

/** Lo que entra y lo que sale de una ruta. Sin `params`, `query` o `body`, no se lee nada de ahí. */
export interface Contract<
  R extends ZodType = ZodType,
  B extends ZodType = ZodType,
  Q extends ZodType = ZodType,
  P extends PathParams = PathParams,
> {
  params?: P;
  query?: Q;
  body?: B;
  /** Lo que el esquema no nombra no sale. Con 204 es `z.void()`. */
  response: R;
  /** Sin él, 200. */
  status?(body: z.output<R>): number;
}

type Nothing = z.ZodObject<Record<never, never>>;
const nothing = z.object({}, 'Datos inválidos.');

interface Input<B extends ZodType, Q extends ZodType, P extends PathParams> {
  body: z.output<B>;
  query: z.output<Q>;
  params: { [K in keyof P]: z.output<P[K]['schema']> };
  req: Request;
  /** Para las cookies. La respuesta la escribe `endpoint` (lo controla ESLint). */
  res: Response;
}

const contracts = new WeakMap<object, Contract>();

export const contractOf = (handler: object): Contract | undefined => contracts.get(handler);

/** La ruta sin los ids del pedido, para el log. */
function routeOf(req: Request): string {
  let base = req.baseUrl;
  for (const [name, value] of Object.entries(req.params)) {
    base = base.replace(`/${String(value)}`, `/:${name}`);
  }
  const route = req.route as { path: string };
  return `${req.method} ${base}${route.path}`;
}

/**
 * La única forma de responder bien: valida lo que entra, llama a `handle` y pasa lo que devuelve por
 * el esquema de respuesta antes de mandarlo.
 */
export function endpoint<
  R extends ZodType,
  B extends ZodType = Nothing,
  Q extends ZodType = Nothing,
  P extends PathParams = Record<never, never>,
>(
  contract: Contract<R, B, Q, P>,
  handle: (input: Input<B, Q, P>) => z.input<R> | Promise<z.input<R>>,
): RequestHandler {
  const run: RequestHandler = async (req, res) => {
    const input = {
      body: parseInput(contract.body ?? nothing, req.body ?? {}),
      params: parseParams(contract.params ?? {}, req.params),
      query: parseInput(contract.query ?? nothing, req.query),
      req,
      res,
    } as Input<B, Q, P>;

    const result = contract.response.safeParse(await handle(input));
    if (!result.success) {
      // Ruta y campos, nunca valores.
      console.error(
        JSON.stringify({
          event: 'http.invalid_response',
          route: routeOf(req),
          fields: result.error.issues.map((issue) => issue.path.join('.')),
        }),
      );
      throw new AppError(500, 'INTERNAL_ERROR', INTERNAL_ERROR_MESSAGE);
    }

    const status = contract.status?.(result.data as z.output<R>) ?? 200;
    if (status === 204) res.status(status).end();
    else res.status(status).json(result.data);
  };
  contracts.set(run, contract as unknown as Contract);
  return run;
}
