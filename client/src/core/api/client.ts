import { apiErrorSchema } from '@gestora/shared/api';
import {
  authResponseSchema,
  type AuthResponse,
  type LoginInput,
  type PublicUser,
  type RegisterInput,
  type VerifyEmailInput,
} from '@gestora/shared/auth';
import { z, type ZodType } from 'zod';

const BASE_URL = '/api/v1';
export const GENERIC_ERROR_MESSAGE = 'Algo salió mal. Probá de nuevo.';
const NETWORK_ERROR_MESSAGE = 'No se pudo conectar. Revisá tu conexión y probá de nuevo.';

export class ApiRequestError extends Error {
  constructor(
    /** 0 si el pedido no llegó a tener respuesta. */
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details: unknown[] = [],
    /** Segundos de espera que pide un 429. */
    readonly retryAfter?: number,
  ) {
    super(message);
    this.name = 'ApiRequestError';
  }
}

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
}

export type SessionEvent =
  { type: 'session'; user: PublicUser } | { type: 'ended'; reason: 'logout' | 'expired' };

const sessionOver = () =>
  new ApiRequestError(401, 'INVALID_SESSION', 'La sesión expiró. Volvé a iniciar sesión.');

function parseJson(text: string): unknown {
  try {
    return text ? JSON.parse(text) : undefined;
  } catch {
    return undefined;
  }
}

function toError(response: Response, payload: unknown): ApiRequestError {
  const parsed = apiErrorSchema.safeParse(payload);
  const { code, message, details } = parsed.success
    ? parsed.data.error
    : { code: 'UNKNOWN', message: GENERIC_ERROR_MESSAGE, details: [] };
  const seconds = Number(response.headers.get('Retry-After') ?? Number.NaN);
  return new ApiRequestError(
    response.status,
    code,
    message,
    details,
    Number.isFinite(seconds) ? seconds : undefined,
  );
}

/**
 * Cliente de la API. El access token vive solo en esta clausura: nunca en el almacenamiento del
 * navegador ni en una URL. El refresh token es una cookie que el JavaScript no ve.
 */
export function createApiClient(fetchFn: typeof fetch = (...args) => fetch(...args)) {
  let accessToken: string | null = null;
  /** Cambia al entrar y al salir: lo que llegue tarde de la sesión anterior se descarta. */
  let epoch = 0;
  /** La cuenta del access token. */
  let account: string | null = null;
  let refreshing: Promise<AuthResponse> | null = null;
  const listeners = new Set<(event: SessionEvent) => void>();

  const emit = (event: SessionEvent) => listeners.forEach((listener) => listener(event));

  async function send<T>(
    path: string,
    schema: ZodType<T>,
    { method = 'GET', body }: RequestOptions,
    token?: string | null,
  ): Promise<T> {
    const headers: Record<string, string> = {};
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (token) headers.Authorization = `Bearer ${token}`;

    let response: Response;
    let text: string;
    try {
      response = await fetchFn(BASE_URL + path, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      text = await response.text();
    } catch {
      throw new ApiRequestError(0, 'NETWORK_ERROR', NETWORK_ERROR_MESSAGE);
    }

    const payload = parseJson(text);
    if (!response.ok) throw toError(response, payload);
    const parsed = schema.safeParse(payload);
    if (!parsed.success) {
      throw new ApiRequestError(response.status, 'BAD_RESPONSE', GENERIC_ERROR_MESSAGE);
    }
    return parsed.data;
  }

  function startSession(response: AuthResponse) {
    // Otra cuenta es otra sesión: lo que se pidió para la anterior no se reintenta con esta.
    if (account && account !== response.data.user.id) epoch += 1;
    account = response.data.user.id;
    accessToken = response.data.accessToken;
    emit({ type: 'session', user: response.data.user });
  }

  function endSession(reason: 'logout' | 'expired') {
    accessToken = null;
    refreshing = null;
    epoch += 1;
    emit({ type: 'ended', reason });
  }

  async function renew(): Promise<AuthResponse> {
    const startedIn = epoch;
    try {
      const response = await send('/auth/refresh', authResponseSchema, { method: 'POST' });
      if (startedIn !== epoch) throw sessionOver();
      startSession(response);
      return response;
    } catch (error) {
      // Solo INVALID_SESSION cierra la sesión: un 429, un 5xx o la red se pueden reintentar.
      const invalid = error instanceof ApiRequestError && error.code === 'INVALID_SESSION';
      if (invalid && startedIn === epoch) endSession('expired');
      throw error;
    }
  }

  /** Un solo pedido de renovación a la vez, compartido por todos los que lo esperan. */
  function refresh(): Promise<AuthResponse> {
    if (refreshing) return refreshing;
    const current: Promise<AuthResponse> = renew().finally(() => {
      if (refreshing === current) refreshing = null;
    });
    refreshing = current;
    return current;
  }

  /** Devuelve solo lo que pasó por el esquema. */
  async function request<T>(
    path: string,
    schema: ZodType<T>,
    options: RequestOptions = {},
  ): Promise<T> {
    const token = accessToken;
    const sentIn = epoch;
    try {
      return await send(path, schema, options, token);
    } catch (error) {
      if (!(error instanceof ApiRequestError) || sentIn !== epoch) throw error;
      if (error.code === 'INVALID_SESSION') endSession('expired');
      if (error.code !== 'UNAUTHORIZED' || !token) throw error;
      // Si otro pedido ya renovó, alcanza con reintentar.
      if (token === accessToken) await refresh();
      if (sentIn !== epoch) throw error;
      return send(path, schema, options, accessToken);
    }
  }

  return {
    request,
    refresh,
    endSession,
    async signIn(
      path:
        '/auth/login' | '/auth/register' | '/auth/google' | '/auth/verify-email' | '/auth/demo',
      input?: LoginInput | RegisterInput | VerifyEmailInput | { credential: string },
    ): Promise<void> {
      const response = await send(path, authResponseSchema, { method: 'POST', body: input });
      refreshing = null;
      epoch += 1;
      startSession(response);
    },
    async signOut(): Promise<void> {
      // Una renovación en curso cambia la cookie: se espera para cerrar la vigente.
      await refreshing?.catch(() => {});
      await send('/auth/logout', z.undefined(), { method: 'POST' });
      endSession('logout');
    },
    /** Cierra todas las sesiones de la cuenta, también esta. Pide el access token vigente. */
    async signOutEverywhere(): Promise<void> {
      await refreshing?.catch(() => {});
      await request('/auth/logout-all', z.undefined(), { method: 'POST' });
      endSession('logout');
    },
    subscribe(listener: (event: SessionEvent) => void): () => void {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

export type ApiClient = ReturnType<typeof createApiClient>;
