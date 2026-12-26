import { FolderSearch } from 'lucide-react';
import { Link } from 'react-router';
import { EmptyState } from '../core/components/EmptyState';
import { useTitle } from '../core/navigation/useTitle';

/** Una dirección que no lleva a ninguna pantalla. */
export function NotFoundPage() {
  useTitle('No encontramos esa página');
  return (
    <EmptyState
      icon={FolderSearch}
      heading="h2"
      title="No encontramos esa página"
      action={
        <Link
          to="/"
          className="inline-flex min-h-11 items-center rounded-field px-2 font-semibold text-accent underline"
        >
          Volver a tus cursos
        </Link>
      }
    >
      Puede que la dirección esté mal escrita.
    </EmptyState>
  );
}
