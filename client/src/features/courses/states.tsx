import { errorMessage } from '../../core/api/errorMessage';
import { Button } from '../../core/components/Button';
import { Notice } from '../../core/components/Notice';
import { Skeleton } from '../../core/components/Skeleton';

/** La grilla de carpetas, igual en el panel, en archivados y en la carga. */
export const COURSE_GRID = 'grid grid-cols-[repeat(auto-fill,minmax(min(100%,16rem),1fr))] gap-5';

export function CoursesLoading() {
  return (
    <>
      <p role="status" className="sr-only">
        Cargando cursos…
      </p>
      <div aria-hidden className={COURSE_GRID}>
        {[0, 1, 2, 3].map((index) => (
          <Skeleton key={index} className="h-47 rounded-card max-sm:h-39" />
        ))}
      </div>
    </>
  );
}

export function LoadError({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  return (
    <div className="flex flex-col items-start gap-3">
      <Notice tone="error">{errorMessage(error)}</Notice>
      <Button variant="secondary" onClick={onRetry}>
        Reintentar
      </Button>
    </div>
  );
}
