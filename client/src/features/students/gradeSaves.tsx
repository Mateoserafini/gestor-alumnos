import { useQueryClient } from '@tanstack/react-query';
import { createContext, useContext, useEffect, useState, useSyncExternalStore } from 'react';
import { Link, Outlet, useMatch } from 'react-router';
import { Button } from '../../core/components/Button';
import { Notice } from '../../core/components/Notice';
import { useUnsaved } from '../../core/navigation/unsaved';
import { useAuth } from '../auth/AuthProvider';
import { createGradeStore, type GradeStore, type Save } from './gradeStore';

const GradeStoreContext = createContext<GradeStore | null>(null);

export function useGradeStore(): GradeStore {
  const store = useContext(GradeStoreContext);
  if (!store) throw new Error('Falta GradeSaves');
  return store;
}

export function useSaves(): Save[] {
  const store = useGradeStore();
  return [...useSyncExternalStore(store.subscribe, store.snapshot).values()];
}

export const unsavedText = (count: number) =>
  count === 1 ? 'Hay 1 nota sin guardar' : `Hay ${count} notas sin guardar`;

/** El aviso, en cualquier pantalla, de lo que no se pudo guardar. */
function FailedBanner() {
  const store = useGradeStore();
  // Las del alumno abierto ya se avisan junto a su casillero.
  const openId = useMatch('/courses/:courseId/students/:studentId')?.params.studentId;
  const failed = useSaves().filter((save) => save.status === 'failed' && save.studentId !== openId);
  const first = failed[0];
  if (!first) return null;
  const names = [...new Set(failed.map((save) => save.studentName))];

  return (
    <div data-behind-panel className="sticky top-2 z-30 mb-4 rounded-field shadow-pop">
      <Notice tone="error">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 wrap-anywhere">
          <p className="min-w-0 flex-1 basis-60">
            {unsavedText(failed.length)}: {names.join('; ')}. {first.error}
          </p>
          <Button variant="secondary" onClick={() => failed.forEach((save) => store.retry(save.key))}>
            Reintentar
          </Button>
          {failed.some((save) => save.gone) && (
            <Button
              variant="quiet"
              onClick={() => failed.forEach((save) => save.gone && store.discard(save.key))}
            >
              Descartar
            </Button>
          )}
          <Link
            to={`/courses/${first.courseId}/students/${first.studentId}`}
            className="inline-flex min-h-11 items-center rounded-field px-3 text-ink underline"
          >
            Ver
          </Link>
        </div>
      </Notice>
    </div>
  );
}

const hasUnsaved = (saves: ReturnType<GradeStore['snapshot']>) =>
  [...saves.values()].some((save) => save.status !== 'saved');

/** Las pantallas con sesión, con las notas por guardar compartidas entre ellas. */
export function GradeSaves() {
  const { client, watchUnsaved, state } = useAuth();
  /** De quién son estas notas. */
  const [owner] = useState(() => (state.status === 'authenticated' ? state.user.id : undefined));
  const queryClient = useQueryClient();
  const [store] = useState(() => createGradeStore(client, queryClient));
  const saves = useSyncExternalStore(store.subscribe, store.snapshot);
  useEffect(() => watchUnsaved(() => hasUnsaved(store.snapshot())), [store, watchUnsaved]);
  // Antes de que las pantallas se desmonten y manden lo que esperaba.
  useEffect(
    () =>
      client.subscribe((event) => {
        if (event.type === 'ended' || event.user.id !== owner) store.close();
      }),
    [client, store, owner],
  );

  useUnsaved({
    when: hasUnsaved(saves),
    // Navegar dentro de la app no las pierde.
    keeps: () => true,
    description: 'Hay notas sin guardar. Si seguís, se pierden.',
  });

  return (
    <GradeStoreContext value={store}>
      <FailedBanner />
      <Outlet />
    </GradeStoreContext>
  );
}
