import { useState } from 'react';
import { Notice } from '../../core/components/Notice';

type Tone = 'success' | 'error';
export type ShowNotice = (message: string, tone?: Tone) => void;

/** El aviso breve de una pantalla. */
export function useNotice() {
  const [shown, setShown] = useState<{ message: string; tone: Tone } | null>(null);
  const notify: ShowNotice = (message, tone = 'success') => setShown({ message, tone });
  return {
    notify,
    dismiss: () => setShown(null),
    notice: shown && (
      <Notice tone={shown.tone} floating onDismiss={() => setShown(null)}>
        {shown.message}
      </Notice>
    ),
  };
}
