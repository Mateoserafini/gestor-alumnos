import { FolderPlus } from 'lucide-react';
import { EmptyState } from '../core/components/EmptyState';

export function HomePage() {
  return (
    <>
      <h2 className="mb-6 text-2xl font-bold">Tus cursos</h2>
      <EmptyState icon={FolderPlus} title="Todavía no tenés cursos">
        Cuando crees el primero, va a aparecer acá como una carpeta.
      </EmptyState>
    </>
  );
}
