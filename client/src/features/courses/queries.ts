import {
  courseResponseSchema,
  coursesResponseSchema,
  type Course,
  type CreateCourseInput,
} from '@gestora/shared/courses';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { courseKeys } from '../../core/api/query';
import { useAuth } from '../auth/AuthProvider';

export function useCourses({ archived = false } = {}) {
  const { client: api } = useAuth();
  return useQuery({
    queryKey: courseKeys.list(archived),
    queryFn: async () => {
      const path = archived ? '/courses?archived=true' : '/courses';
      return (await api.request(path, coursesResponseSchema)).data.courses;
    },
  });
}

const coursePath = (courseId: string) => `/courses/${encodeURIComponent(courseId)}`;

export function useCourse(courseId: string) {
  const { client: api } = useAuth();
  return useQuery({
    queryKey: courseKeys.detail(courseId),
    queryFn: async () =>
      (await api.request(coursePath(courseId), courseResponseSchema)).data.course,
  });
}

/** Guarda el orden del panel: todos los cursos activos. */
export function useReorderCourses() {
  const { client: api } = useAuth();
  const queryClient = useQueryClient();
  return useMutation({
    // De a uno y en orden: así el último que mueve es el que queda guardado.
    scope: { id: 'course-order' },
    mutationFn: (courseIds: string[]) =>
      api.request('/courses/order', coursesResponseSchema, { method: 'PUT', body: { courseIds } }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: courseKeys.all }),
  });
}

/** Escritura sobre un curso, con la invalidación de `core/api/query`. */
function useCourseMutation<T>(send: (variables: T) => Promise<{ data: { course: Course } }>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: send,
    onSettled: () => queryClient.invalidateQueries({ queryKey: courseKeys.all }),
  });
}

/** Sin `id` crea; con `id` edita. */
export function useSaveCourse() {
  const { client: api } = useAuth();
  return useCourseMutation(({ id, input }: { id?: string; input: CreateCourseInput }) =>
    api.request(id ? coursePath(id) : '/courses', courseResponseSchema, {
      method: id ? 'PATCH' : 'POST',
      body: input,
    }),
  );
}

export function useSetArchived() {
  const { client: api } = useAuth();
  return useCourseMutation(({ id, archived }: { id: string; archived: boolean }) =>
    api.request(`${coursePath(id)}/${archived ? 'archive' : 'restore'}`, courseResponseSchema, {
      method: 'POST',
    }),
  );
}
