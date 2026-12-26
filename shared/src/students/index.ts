import { z } from 'zod';
import { isVisibleText, TEXT_NOT_ALLOWED } from '../auth/text';
import { nucleusGradesSchema } from '../grades/index';

export const STUDENT_NAME_MAX_LENGTH = 80;

const INVALID_BODY = 'Datos inválidos.';

const requiredName = (required: string, label: string) =>
  z
    .string(required)
    .trim()
    .min(1, required)
    .max(STUDENT_NAME_MAX_LENGTH, `${label} admite hasta ${STUDENT_NAME_MAX_LENGTH} caracteres.`)
    .refine(isVisibleText, TEXT_NOT_ALLOWED);

const fields = {
  firstName: requiredName('Ingresá el nombre.', 'El nombre'),
  lastName: requiredName('Ingresá el apellido.', 'El apellido'),
};

export const createStudentInputSchema = z.object(fields, INVALID_BODY);

/** Cambios parciales: lo que no llega no se toca. */
export const updateStudentInputSchema = createStudentInputSchema.partial();

/** Filtro de `GET /courses/:courseId/students`, tal como llega en el query string. */
export const listStudentsQuerySchema = z.object({
  archived: z
    .enum(['true', 'false'], INVALID_BODY)
    .transform((value) => value === 'true')
    .optional(),
});

export type CreateStudentInput = z.infer<typeof createStudentInputSchema>;
export type UpdateStudentInput = z.infer<typeof updateStudentInputSchema>;
export type ListStudentsQuery = z.infer<typeof listStudentsQuerySchema>;

export const studentSchema = z.object({
  id: z.uuid(),
  courseId: z.uuid(),
  firstName: z.string(),
  lastName: z.string(),
  /** ISO 8601. Con valor, el alumno está archivado y es de solo lectura. */
  archivedAt: z.iso.datetime().nullable(),
  /** Uno por núcleo del curso, del 1 en adelante. */
  nuclei: z.array(nucleusGradesSchema),
});
export type Student = z.infer<typeof studentSchema>;

/** `GET`, `POST`, `PATCH`, `archive` y `restore` de un alumno. */
export const studentResponseSchema = z.object({ data: z.object({ student: studentSchema }) });
export type StudentResponse = z.infer<typeof studentResponseSchema>;

/** `GET /courses/:courseId/students`, por apellido y nombre. */
export const studentsResponseSchema = z.object({
  data: z.object({ students: z.array(studentSchema) }),
});
export type StudentsResponse = z.infer<typeof studentsResponseSchema>;
