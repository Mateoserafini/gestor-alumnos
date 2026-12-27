import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useState,
  type ReactNode,
} from 'react';
import { useBlocker } from 'react-router';
import { ConfirmDialog } from '../components/ConfirmDialog';

export type UnsavedSource = {
  /** Hay algo que todavía no está guardado en el server. */
  when: boolean;
  /** La navegación que no lo pierde (porque lo que lo guarda sigue montado). */
  keeps?: (pathname: string) => boolean;
  /** No se pregunta: "atrás" no hace nada hasta que termine. Las otras navegaciones pasan. */
  stay?: boolean;
  title?: string;
  description?: string;
};

type Source = UnsavedSource & { discarded: boolean };
type Asking = { source: Source; proceed: () => void; cancel: () => void };

type LeaveAction = () => void | Promise<boolean>;

type Guard = {
  register: (source: Source) => () => void;
  /**
   * Ejecuta `action` cuando no queda nada por perder; si hay algo, pregunta antes. `atRisk` acota
   * qué se perdería. Si `action` contesta `false` no se fue: lo descartado vuelve a protegerse.
   */
  confirmLeave: (action: LeaveAction, atRisk?: (source: Source) => boolean) => void;
};

const UnsavedContext = createContext<Guard | null>(null);

const DEFAULT_TITLE = '¿Descartar los cambios?';
const DEFAULT_DESCRIPTION = 'Lo que escribiste en el formulario no se guardó.';

const losing = (source: Source) => source.when && !source.discarded;

/**
 * La única protección de cambios sin guardar de la app: enlaces, "atrás" del navegador, recargar,
 * cerrar la pestaña y lo que se cierra sin navegar (`confirmLeave`). Necesita un router de datos.
 */
export function UnsavedProvider({ children }: { children: ReactNode }) {
  const [sources] = useState(() => new Set<Source>());
  const [asking, setAsking] = useState<Asking | null>(null);

  const find = useCallback(
    (match: (source: Source) => boolean) =>
      [...sources].find((source) => losing(source) && match(source)),
    [sources],
  );

  const blocker = useBlocker(
    ({ currentLocation, nextLocation, historyAction }) =>
      currentLocation.pathname !== nextLocation.pathname &&
      !!find((source) =>
        source.stay ? historyAction === 'POP' : !source.keeps?.(nextLocation.pathname),
      ),
  );
  const staying = blocker.state === 'blocked' && !!find((source) => !!source.stay);
  useEffect(() => {
    if (staying) blocker.reset?.();
  }, [staying]);

  const [guard] = useState<Guard>(() => ({
    register(source) {
      sources.add(source);
      return () => void sources.delete(source);
    },
    confirmLeave(action, atRisk = () => true) {
      const found = [...sources].filter((source) => losing(source) && atRisk(source));
      if (found.length === 0) return void action();
      setAsking({
        source: found[0]!,
        cancel: () => {},
        proceed: () => {
          // Lo descartado no vuelve a trabar la navegación que haga `action`.
          const discard = (discarded: boolean) =>
            found.forEach((source) => (source.discarded = discarded));
          discard(true);
          void action()?.then((left) => discard(left));
        },
      });
    },
  }));

  useEffect(() => {
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (find(() => true)) event.preventDefault();
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [find]);

  const blocked: Asking | null =
    blocker.state === 'blocked' && !staying
      ? {
          source: find((source) => !source.keeps?.(blocker.location.pathname))!,
          proceed: blocker.proceed,
          cancel: blocker.reset,
        }
      : null;
  const shown = blocked ?? asking;

  return (
    <UnsavedContext value={guard}>
      {children}
      <ConfirmDialog
        open={shown !== null}
        title={shown?.source?.title ?? DEFAULT_TITLE}
        description={shown?.source?.description ?? DEFAULT_DESCRIPTION}
        confirmLabel="Descartar"
        onCancel={() => {
          setAsking(null);
          shown?.cancel();
        }}
        onConfirm={() => {
          setAsking(null);
          shown?.proceed();
        }}
      />
    </UnsavedContext>
  );
}

function useGuard(): Guard {
  const guard = useContext(UnsavedContext);
  if (!guard) throw new Error('Falta UnsavedProvider');
  return guard;
}

/** Como `confirmLeave`; con `to`, solo pregunta por lo que se perdería al ir a esa ruta. */
export function useConfirmLeave() {
  const guard = useGuard();
  return useCallback(
    (action: LeaveAction, to?: string) =>
      guard.confirmLeave(action, to === undefined ? undefined : (source) => !source.keeps?.(to)),
    [guard],
  );
}

/** Declara algo sin guardar. Devuelve cómo preguntar solo por eso antes de cerrarlo. */
export function useUnsaved({ when, keeps, stay, title, description }: UnsavedSource) {
  const guard = useGuard();
  const [source] = useState<Source>(() => ({ when: false, discarded: false }));

  // Antes de que cualquier evento posterior al render pueda navegar.
  useLayoutEffect(() => {
    Object.assign(source, { when, keeps, stay, title, description, discarded: false });
  });
  useLayoutEffect(() => guard.register(source), [guard, source]);

  return useCallback(
    (action: () => void) => guard.confirmLeave(action, (other) => other === source),
    [guard, source],
  );
}
