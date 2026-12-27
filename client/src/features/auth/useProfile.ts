import { userResponseSchema, type PublicUser, type UpdateMeInput } from '@gestora/shared/auth';
import { focusManager } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ApiClient } from '../../core/api/client';
import { errorMessage } from '../../core/api/errorMessage';

export type Preferences = Pick<UpdateMeInput, 'theme' | 'accentColor'>;

/** Lo que se eligió y todavía no confirmó el server. */
type Queue = { owner: string; change: Preferences };

/**
 * La cuenta de quien está adentro: lo que se ve, cómo se guarda y cómo se entera de lo que se
 * cambió en otra pestaña. El tema y el color se ven en el acto y van de a un pedido: gana el
 * último. Si no se pueden guardar, vuelve lo que tiene el server.
 */
export function useProfile(
  client: ApiClient,
  /** La cuenta según el server. */
  saved: PublicUser | null,
  onSaved: (next: (user: PublicUser) => PublicUser) => void,
) {
  const [pending, setPending] = useState<Queue>();
  const [error, setError] = useState<string>();
  const queue = useRef<Queue | null>(null);
  /** Cambia con cada escritura: lo leído antes o mientras tanto puede estar atrasado. */
  const writes = useRef(0);

  const update = useCallback(
    async (input: UpdateMeInput) => {
      writes.current += 1;
      try {
        const { data } = await client.request('/me', userResponseSchema, {
          method: 'PATCH',
          body: input,
        });
        // Solo lo que se mandó: otra escritura en curso puede haber cambiado el resto.
        const changed = Object.fromEntries(
          Object.keys(input).map((key) => [key, data.user[key as keyof UpdateMeInput]]),
        );
        onSaved((user) => (user.id === data.user.id ? { ...user, ...changed } : user));
      } finally {
        writes.current += 1;
      }
    },
    [client, onSaved],
  );

  const drain = useCallback(
    async (current: Queue) => {
      // `queue` cambia al salir: lo que esperaba ya no se manda.
      while (queue.current === current) {
        const sent = current.change;
        try {
          await update(sent);
          if (current.change === sent) break;
        } catch (cause) {
          if (queue.current !== current) return;
          // Con un cambio más nuevo, se reintenta todo junto; el aviso es solo por el último.
          if (current.change === sent) {
            setError(errorMessage(cause));
            break;
          }
        }
      }
      if (queue.current !== current) return;
      queue.current = null;
      setPending(undefined);
    },
    [update],
  );

  const owner = saved?.id;

  const savePreferences = useCallback(
    (change: Preferences) => {
      if (!owner) return;
      setError(undefined);
      const current = queue.current;
      if (current) {
        current.change = { ...current.change, ...change };
        setPending({ ...current });
        return;
      }
      const next = { owner, change };
      queue.current = next;
      setPending({ ...next });
      void drain(next);
    },
    [owner, drain],
  );

  /** Al cerrar la sesión o cambiar de cuenta. */
  const reset = useCallback(() => {
    queue.current = null;
    setPending(undefined);
    setError(undefined);
  }, []);

  // Al volver a la ventana se relee la cuenta: otra pestaña u otro equipo pudo cambiarla.
  useEffect(
    () =>
      focusManager.subscribe((focused) => {
        if (!focused || !owner) return;
        const before = writes.current;
        client
          .request('/me', userResponseSchema)
          .then(({ data }) => {
            if (writes.current !== before || queue.current) return;
            onSaved((user) =>
              user.id === data.user.id && JSON.stringify(user) !== JSON.stringify(data.user)
                ? data.user
                : user,
            );
          })
          // Se vuelve a leer la próxima vez; una sesión vencida ya la cierra el cliente.
          .catch(() => {});
      }),
    [client, owner, onSaved],
  );

  const user = useMemo(
    () => (saved && pending?.owner === saved.id ? { ...saved, ...pending.change } : saved),
    [saved, pending],
  );

  return {
    user,
    savePreferences,
    saveName: useCallback((name: string) => update({ name }), [update]),
    preferencesError: error,
    dismissPreferencesError: useCallback(() => setError(undefined), []),
    reset,
  };
}
