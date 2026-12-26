import { useState } from 'react';
import { Notice } from '../../core/components/Notice';

type Tone = 'success' | 'error';
export type ShowNotice = (message: string, tone?: Tone) => void;

/** El aviso breve de una pantalla. */
export function useNotice() {
  const [shown, setShown] = useState<{ message: string; tone: Tone; id: number } | null>(null);
  const notify: ShowNotice = (message, tone = 'success') =>
    setShown((last) => ({ message, tone, id: (last?.id ?? 0) + 1 }));
  return {
    notify,
    dismiss: () => setShown(null),
    notice: shown && (
      // Cada aviso nuevo empieza a contar su tiempo.
      <Notice key={shown.id} tone={shown.tone} floating onDismiss={() => setShown(null)}>
        {shown.message}
      </Notice>
    ),
  };
}
