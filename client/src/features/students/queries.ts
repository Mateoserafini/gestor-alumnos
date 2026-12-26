import {
  studentResponseSchema,
  studentsResponseSchema,
  type Student,
  type UpdateStudentInput,
} from '@gestora/shared/students';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { courseKeys } from '../../core/api/query';
import { useAuth } from '../auth/AuthProvider';

export const studentName = ({ lastName, firstName }: Pick<Student, 'lastName' | 'firstName'>) =>
  `${lastName}, ${firstName}`;

export const courseStudentsPath = (courseId: string) =>
  `/courses/${encodeURIComponent(courseId)}/students`;

const studentPath = (studentId: string) => `/students/${encodeURIComponent(studentId)}`;

export function useStudents(courseId: string, { archived = false } = {}) {
  const { client: api } = useAuth();
  return useQuery({
    queryKey: [...courseKeys.students(courseId), archived ? 'archived' : 'active'],
    queryFn: async () => {
      const path = courseStudentsPath(courseId) + (archived ? '?archived=true' : '');
      return (await api.request(path, studentsResponseSchema)).data.students;
    },
  });
}

/** Escritura sobre un alumno, con la invalidación de `core/api/query`. */
function useStudentMutation<T>(send: (variables: T) => Promise<unknown>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: send,
    onSettled: () => queryClient.invalidateQueries({ queryKey: courseKeys.all }),
  });
}

export function useRenameStudent() {
  const { client: api } = useAuth();
  return useStudentMutation(({ id, input }: { id: string; input: UpdateStudentInput }) =>
    api.request(studentPath(id), studentResponseSchema, { method: 'PATCH', body: input }),
  );
}

export function useSetStudentArchived() {
  const { client: api } = useAuth();
  return useStudentMutation(({ id, archived }: { id: string; archived: boolean }) =>
    api.request(
      `${studentPath(id)}/${archived ? 'archive' : 'restore'}`,
      studentResponseSchema,
      { method: 'POST' },
    ),
  );
}
