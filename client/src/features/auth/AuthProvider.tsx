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
import { flushSync } from 'react-dom';
import { api } from '../../core/api';
import { ApiRequestError, type ApiClient } from '../../core/api/client';
import { errorMessage } from '../../core/api/errorMessage';
import { applyUserTheme } from '../../core/design/theme';
import { useProfile, type Preferences } from './useProfile';

export const SESSION_CHANNEL = 'gestora.session';

/** Marca que la sesión de este navegador era una demo: nada de la cuenta, solo eso. */
const DEMO_KEY = 'gestora.demo';

/** Sin sesión y con la marca, la demo terminó: salir o entrar con otra cuenta la borran. */
export function demoWasOpen(): boolean {
  try {
    return localStorage.getItem(DEMO_KEY) !== null;
  } catch {
    return false;
  }
}

function markDemo(open: boolean): void {
  try {
    if (open) localStorage.setItem(DEMO_KEY, '1');
    else localStorage.removeItem(DEMO_KEY);
  } catch {
    // Sin almacenamiento solo se pierde el aviso de que la demo terminó.
  }
}

export type AuthState =
  | { status: 'loading' }
  /** No se pudo saber si hay sesión (429, 5xx o sin red): se ofrece reintentar. */
  | { status: 'unavailable'; message: string }
  /**
   * `ended`: la sesión que había terminó sin que se cerrara desde acá (venció, o se cerró en otra
   * pestaña); `unsaved`, si quedaba algo por guardar.
   */
  | {
      status: 'anonymous';
      signedOut: boolean;
      ended?: { by: 'expiry' | 'other-tab'; unsaved: boolean };
    }
  | { status: 'authenticated'; user: PublicUser };

interface AuthContextValue {
  state: AuthState;
  /** El cliente que tiene la sesión: con este se piden los datos. */
  client: ApiClient;
  login: (input: LoginInput) => Promise<void>;
  register: (input: RegisterInput) => Promise<void>;
  /** Crea una cuenta demo y entra, sin formulario. */
  startDemo: () => Promise<void>;
  /** Si el server no la cierra, lanza el error y la sesión sigue abierta. */
  logout: () => Promise<void>;
  /** Como `logout`, en todos los dispositivos. */
  logoutEverywhere: () => Promise<void>;
  retry: () => void;
  /** Quien tiene cambios sin mandar lo declara: si la sesión vence, el ingreso lo dice. */
  watchUnsaved: (hasUnsaved: () => boolean) => () => void;
  /** Tema y color: se ven en el acto y se guardan en la cuenta (`useProfile`). */
  savePreferences: (change: Preferences) => void;
  /** El último cambio de tema o color no se pudo guardar y se deshizo. */
  preferencesError?: string;
  dismissPreferencesError: () => void;
  /** Si no se guarda, lanza el error. */
  saveName: (name: string) => Promise<void>;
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
  /** Con la cuenta según el server; lo que se muestra es `state`, más abajo. */
  const [session, setState] = useState<AuthState>({ status: 'loading' });
  const userId = useRef<string | null>(null);
  const channel = useRef<BroadcastChannel | null>(null);
  const [unsavedChecks] = useState(() => new Set<() => boolean>());
  /** El cierre en curso lo pidió otra pestaña. */
  const fromOtherTab = useRef(false);

  const onSaved = useCallback(
    (next: (user: PublicUser) => PublicUser) =>
      setState((current) => {
        if (current.status !== 'authenticated') return current;
        const user = next(current.user);
        return user === current.user ? current : { ...current, user };
      }),
    [],
  );
  const profile = useProfile(
    client,
    session.status === 'authenticated' ? session.user : null,
    onSaved,
  );
  const { user, reset, savePreferences, saveName } = profile;
  const { preferencesError, dismissPreferencesError } = profile;
  const state = useMemo<AuthState>(
    () => (user ? { status: 'authenticated', user } : session),
    [session, user],
  );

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
        // Sin una sesión anterior (primera carga) no terminó nada; y si la cerró desde acá, ya
        // se le preguntó por lo que faltaba guardar.
        const by =
          event.type !== 'ended' || !userId.current
            ? undefined
            : event.reason === 'expired'
              ? ('expiry' as const)
              : fromOtherTab.current
                ? ('other-tab' as const)
                : undefined;
        // Se mira ya, antes de que las pantallas se desmonten.
        const ended = by && { by, unsaved: [...unsavedChecks].some((check) => check()) };
        // Queda guardado: al volver a abrir la app, el ingreso puede decir que la demo terminó.
        if (event.type === 'session') markDemo(!!event.user.demoExpiresAt);
        else if (event.reason === 'logout') markDemo(false);
        // Los datos cacheados son de una sola cuenta.
        if (nextId === null || (userId.current && userId.current !== nextId)) {
          queryClient.clear();
          reset();
        }
        userId.current = nextId;
        setState(
          event.type === 'session'
            ? { status: 'authenticated', user: event.user }
            : { status: 'anonymous', signedOut: event.reason === 'logout', ended },
        );
      }),
    [client, queryClient, reset, unsavedChecks],
  );

  useEffect(() => {
    const current = new BroadcastChannel(SESSION_CHANNEL);
    current.onmessage = (event) => {
      if (event.data !== 'logout') return;
      fromOtherTab.current = true;
      client.endSession('logout');
      fromOtherTab.current = false;
    };
    channel.current = current;
    return () => current.close();
  }, [client]);

  const restore = useCallback(
    function attempt() {
      setState({ status: 'loading' });
      // Si la conexión vuelve con el pedido en camino, no habrá otro aviso: se anota.
      let cameBack = false;
      const note = () => (cameBack = true);
      window.addEventListener('online', note);
      client
        .refresh()
        .catch((error: unknown) => {
          const anonymous = error instanceof ApiRequestError && error.status === 401;
          if (cameBack && !anonymous) return attempt();
          // `flushSync`: la pantalla de reintento ya escucha cuando se deja de anotar.
          flushSync(() =>
            setState((current) => {
              if (current.status !== 'loading') return current;
              return anonymous
                ? { status: 'anonymous', signedOut: false }
                : { status: 'unavailable', message: errorMessage(error) };
            }),
          );
        })
        .finally(() => window.removeEventListener('online', note));
    },
    [client],
  );

  useEffect(restore, [restore]);

  // Si abrió sin conexión quedó la pantalla de reintento: cuando vuelve, se prueba sola. `layout`:
  // escucha desde que se ve; un aviso anterior a un efecto diferido se perdería.
  useLayoutEffect(() => {
    if (session.status !== 'unavailable') return;
    window.addEventListener('online', restore);
    return () => window.removeEventListener('online', restore);
  }, [session.status, restore]);

  useLayoutEffect(() => applyUserTheme(user), [user]);

  const value = useMemo<AuthContextValue>(
    () => ({
      state,
      client,
      login: (input) => client.signIn('/auth/login', input),
      register: (input) => client.signIn('/auth/register', input),
      startDemo: () => client.signIn('/auth/demo'),
      logout: async () => {
        await client.signOut();
        channel.current?.postMessage('logout');
      },
      logoutEverywhere: async () => {
        await client.signOutEverywhere();
        channel.current?.postMessage('logout');
      },
      retry: restore,
      watchUnsaved,
      savePreferences,
      preferencesError,
      dismissPreferencesError,
      saveName,
    }),
    [
      state,
      client,
      restore,
      watchUnsaved,
      savePreferences,
      preferencesError,
      dismissPreferencesError,
      saveName,
    ],
  );

  return <AuthContext value={value}>{children}</AuthContext>;
}

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth necesita un AuthProvider');
  return value;
}
