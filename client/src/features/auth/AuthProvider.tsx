import type { LoginInput, PublicUser, RegisterInput } from '@gestora/shared/auth';
import { useQueryClient } from '@tanstack/react-query';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { api } from '../../core/api';
import { ApiRequestError, type ApiClient } from '../../core/api/client';
import { errorMessage } from '../../core/api/errorMessage';
import { applyUserTheme } from '../../core/design/theme';

export const SESSION_CHANNEL = 'gestora.session';

export type AuthState =
  | { status: 'loading' }
  /** No se pudo saber si hay sesión (429, 5xx o sin red): se ofrece reintentar. */
  | { status: 'unavailable'; message: string }
  /** `expired`: la sesión que había venció; `unsaved`, si quedaba algo por guardar. */
  | { status: 'anonymous'; signedOut: boolean; expired?: { unsaved: boolean } }
  | { status: 'authenticated'; user: PublicUser };

interface AuthContextValue {
  state: AuthState;
  /** El cliente que tiene la sesión: con este se piden los datos. */
  client: ApiClient;
  login: (input: LoginInput) => Promise<void>;
  register: (input: RegisterInput) => Promise<void>;
  /** Si el server no la cierra, lanza el error y la sesión sigue abierta. */
  logout: () => Promise<void>;
  retry: () => void;
  /** Quien tiene cambios sin mandar lo declara: si la sesión vence, el ingreso lo dice. */
  watchUnsaved: (hasUnsaved: () => boolean) => () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({
  client = api,
  children,
}: {
  client?: ApiClient;
  children: ReactNode;
}) {
  const queryClient = useQueryClient();
  const [state, setState] = useState<AuthState>({ status: 'loading' });
  const userId = useRef<string | null>(null);
  const channel = useRef<BroadcastChannel | null>(null);
  const [unsavedChecks] = useState(() => new Set<() => boolean>());

  const watchUnsaved = useCallback(
    (hasUnsaved: () => boolean) => {
      unsavedChecks.add(hasUnsaved);
      return () => void unsavedChecks.delete(hasUnsaved);
    },
    [unsavedChecks],
  );

  useEffect(
    () =>
      client.subscribe((event) => {
        const nextId = event.type === 'session' ? event.user.id : null;
        // Sin una sesión anterior (primera carga) no hay nada que haya vencido. Se mira ya,
        // antes de que las pantallas se desmonten.
        const expired =
          event.type === 'ended' && event.reason === 'expired' && userId.current
            ? { unsaved: [...unsavedChecks].some((check) => check()) }
            : undefined;
        // Los datos cacheados son de una sola cuenta.
        if (nextId === null || (userId.current && userId.current !== nextId)) queryClient.clear();
        userId.current = nextId;
        setState(
          event.type === 'session'
            ? { status: 'authenticated', user: event.user }
            : { status: 'anonymous', signedOut: event.reason === 'logout', expired },
        );
      }),
    [client, queryClient, unsavedChecks],
  );

  useEffect(() => {
    const current = new BroadcastChannel(SESSION_CHANNEL);
    current.onmessage = (event) => {
      if (event.data === 'logout') client.endSession('logout');
    };
    channel.current = current;
    return () => current.close();
  }, [client]);

  const restore = useCallback(() => {
    setState({ status: 'loading' });
    client.refresh().catch((error: unknown) => {
      const anonymous = error instanceof ApiRequestError && error.status === 401;
      setState((current) => {
        if (current.status !== 'loading') return current;
        return anonymous
          ? { status: 'anonymous', signedOut: false }
          : { status: 'unavailable', message: errorMessage(error) };
      });
    });
  }, [client]);

  useEffect(restore, [restore]);

  const user = state.status === 'authenticated' ? state.user : null;
  useLayoutEffect(() => applyUserTheme(user), [user]);

  const value = useMemo<AuthContextValue>(
    () => ({
      state,
      client,
      login: (input) => client.signIn('/auth/login', input),
      register: (input) => client.signIn('/auth/register', input),
      logout: async () => {
        await client.signOut();
        channel.current?.postMessage('logout');
      },
      retry: restore,
      watchUnsaved,
    }),
    [state, client, restore, watchUnsaved],
  );

  return <AuthContext value={value}>{children}</AuthContext>;
}

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth necesita un AuthProvider');
  return value;
}
