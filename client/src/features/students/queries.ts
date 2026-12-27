import {
  studentDetailResponseSchema,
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

/** Fuera de `courseKeys.students`: ahí van las listas, que las notas reescriben. */
const studentKey = (courseId: string, studentId: string) =>
  [...courseKeys.detail(courseId), 'student', studentId] as const;

/** El alumno abierto, con lo que la lista no trae. */
export function useStudent(courseId: string, studentId: string) {
  const { client: api } = useAuth();
  return useQuery({
    queryKey: studentKey(courseId, studentId),
    queryFn: async () =>
      (await api.request(studentPath(studentId), studentDetailResponseSchema)).data.student,
  });
}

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

export function useUpdateStudent() {
  const { client: api } = useAuth();
  const queryClient = useQueryClient();
  return useStudentMutation(async ({ id, input }: { id: string; input: UpdateStudentInput }) => {
    const { data } = await api.request(studentPath(id), studentDetailResponseSchema, {
      method: 'PATCH',
      body: input,
    });
    // Antes de releer: si la relectura falla, a la vista queda lo guardado y no lo anterior.
    const queryKey = studentKey(data.student.courseId, id);
    await queryClient.cancelQueries({ queryKey });
    queryClient.setQueryData(queryKey, data.student);
  });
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
