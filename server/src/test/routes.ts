import { Router, type Express } from 'express';
import { vi } from 'vitest';
import { contractOf, type Contract } from '../core/http/endpoint';
import { testApp } from '../modules/auth/__tests__/http';
import type { Method } from './teaching';

export interface MountedRoute {
  method: Method;
  /** Ruta completa, con los parámetros sin reemplazar: `/api/v1/courses/:courseId`. */
  path: string;
  /** La del `endpoint` que responde; sin él, la ruta no valida lo que entra ni lo que sale. */
  contract?: Contract;
}

interface Layer {
  handle: ((...args: unknown[]) => unknown) & { stack?: Layer[] };
  name: string;
  route?: { path: unknown; stack: Layer[]; methods: Record<string, boolean> };
}

const join = (base: string, path: string) => `${base}${path}`.replace(/\/+/g, '/').replace(/(.)\/$/, '$1');

/**
 * Las rutas que la app monta de verdad. Express no guarda con qué prefijo se montó cada router, así
 * que se anota al pasar por `use` mientras se arma la app.
 */
export function mountedApp(): { app: Express; routes: MountedRoute[]; middleware: string[] } {
  const prefixes = new Map<unknown, string>();
  const original = Router.prototype.use;
  const spy = vi.spyOn(Router.prototype, 'use').mockImplementation(function (
    this: { stack: Layer[] },
    ...args: unknown[]
  ) {
    const before = this.stack.length;
    const result = original.apply(this, args);
    const [first] = args;
    for (const layer of this.stack.slice(before)) {
      prefixes.set(layer, typeof first === 'string' ? first : '');
    }
    return result;
  });
  const app = testApp();
  spy.mockRestore();

  const routes: MountedRoute[] = [];
  /** Lo montado con `use`, en orden: `prefijo nombre`. */
  const middleware: string[] = [];
  const walk = (stack: Layer[], base: string) => {
    for (const layer of stack) {
      if (layer.route) {
        const { path, methods, stack: handlers } = layer.route;
        if (typeof path !== 'string') throw new Error(`Ruta que no es un texto: ${String(path)}`);
        const contract = contractOf(handlers.at(-1)!.handle);
        for (const method of Object.keys(methods)) {
          routes.push({ method: method as Method, path: join(base, path), contract });
        }
      } else if (layer.handle.stack) {
        walk(layer.handle.stack, join(base, prefixes.get(layer) ?? ''));
      } else {
        middleware.push(`${join(base, prefixes.get(layer) ?? '') || '/'} ${layer.name}`);
      }
    }
  };
  walk((app as unknown as { router: { stack: Layer[] } }).router.stack, '');
  return { app, routes, middleware };
}

export const nameOf = ({ method, path }: MountedRoute) => `${method} ${path}`;

export const paramsOf = ({ path }: MountedRoute) =>
  [...path.matchAll(/:(\w+)/g)].map((match) => match[1]!);
