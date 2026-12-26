import { CircleAlert, CircleCheck, Info, X } from 'lucide-react';
import { useEffect, useEffectEvent, type ReactNode } from 'react';
import { IconButton } from './IconButton';

const TONES = {
  info: { Icon: Info, className: 'bg-paper-3 text-ink' },
  success: { Icon: CircleCheck, className: 'bg-pass-soft text-pass' },
  error: { Icon: CircleAlert, className: 'bg-fail-soft text-fail' },
};

const SUCCESS_MS = 6000;

/**
 * Aviso en la página; con `floating` es un aviso breve abajo de la pantalla. El de éxito que se
 * puede cerrar se va solo; los errores quedan.
 */
export function Notice({
  tone = 'info',
  floating = false,
  onDismiss,
  children,
}: {
  tone?: keyof typeof TONES;
  floating?: boolean;
  onDismiss?: () => void;
  children: ReactNode;
}) {
  const { Icon, className } = TONES[tone];
  const expires = tone === 'success' && onDismiss !== undefined;
  const expire = useEffectEvent(() => onDismiss?.());

  useEffect(() => {
    if (!expires) return;
    const timer = setTimeout(expire, SUCCESS_MS);
    return () => clearTimeout(timer);
  }, [expires]);
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={`flex min-h-11 items-center gap-3 rounded-field px-4 text-sm font-semibold ${className} ${
        floating
          ? 'fixed inset-x-4 bottom-4 z-50 mx-auto w-fit max-w-[calc(100%-2rem)] shadow-pop'
          : ''
      }`}
    >
      <Icon aria-hidden className="size-5 shrink-0" />
      <div className="min-w-0 flex-1 py-2.5">{children}</div>
      {onDismiss && (
        <IconButton label="Cerrar aviso" icon={X} className="-mr-3 text-current" onClick={onDismiss} />
      )}
    </div>
  );
}
