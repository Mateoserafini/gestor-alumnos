import { studentResponseSchema, type CreateStudentInput } from '@gestora/shared/students';
import { useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { errorMessage } from '../../core/api/errorMessage';
import { courseKeys } from '../../core/api/query';
import { useUnsaved } from '../../core/navigation/unsaved';
import { useAuth } from '../auth/AuthProvider';
import { courseStudentsPath } from './queries';

export type Addition = {
  id: number;
  input: CreateStudentInput;
  status: 'saving' | 'failed';
  error?: string;
};

const EMPTY = { firstName: '', lastName: '' };

/**
 * La carga de alumnos de un curso. Vive en la pantalla y no en el panel: cerrarlo no pierde lo que
 * está en camino ni lo que falló.
 */
export function useAddStudents(courseId: string, open: boolean) {
  const { client: api } = useAuth();
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState(EMPTY);
  const [additions, setAdditions] = useState<Addition[]>([]);
  const [added, setAdded] = useState<CreateStudentInput>();
  const nextId = useRef(0);

  const typed = draft.firstName.trim() !== '' || draft.lastName.trim() !== '';
  const leaveDraft = useUnsaved({ when: open && typed });
  useUnsaved({
    when: additions.length > 0,
    keeps: (pathname) => pathname.startsWith(`/courses/${courseId}`),
    description: 'Hay alumnos que todavía no se guardaron.',
  });

  const update = (id: number, changes: Partial<Addition> | null) =>
    setAdditions((list) =>
      changes === null
        ? list.filter((item) => item.id !== id)
        : list.map((item) => (item.id === id ? { ...item, ...changes } : item)),
    );

  async function send(id: number, input: CreateStudentInput) {
    try {
      await api.request(courseStudentsPath(courseId), studentResponseSchema, {
        method: 'POST',
        body: input,
      });
      update(id, null);
      setAdded(input);
    } catch (error) {
      update(id, { status: 'failed', error: errorMessage(error) });
    }
    // También refresca la cantidad de alumnos de la carpeta.
    await queryClient.invalidateQueries({ queryKey: courseKeys.all });
  }

  return {
    draft,
    setDraft,
    additions,
    added,
    leaveDraft,
    reset() {
      setDraft(EMPTY);
      setAdded(undefined);
    },
    add(input: CreateStudentInput) {
      const id = ++nextId.current;
      setDraft(EMPTY);
      setAdded(undefined);
      setAdditions((list) => [...list, { id, input, status: 'saving' }]);
      void send(id, input);
    },
    retry({ id, input }: Addition) {
      update(id, { status: 'saving', error: undefined });
      void send(id, input);
    },
    discard: (id: number) => update(id, null),
  };
}

export type AddStudents = ReturnType<typeof useAddStudents>;
