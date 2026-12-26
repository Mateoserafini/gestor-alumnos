import { z } from 'zod';
import { isVisibleText, TEXT_NOT_ALLOWED } from '../auth/text';
import { MAX_SCORE, MIN_SCORE } from '../grades/index';

export const DEFAULT_NUCLEUS_COUNT = 8;
export const MIN_NUCLEUS_COUNT = 1;
export const MAX_NUCLEUS_COUNT = 20;
export const DEFAULT_PASSING_SCORE = 7;
export const MIN_SCHOOL_YEAR = 2000;
export const MAX_SCHOOL_YEAR = 2100;

/** Turnos: mañana, tarde, vespertino y noche. */
export const SHIFTS = ['morning', 'afternoon', 'evening', 'night'] as const;
export type Shift = (typeof SHIFTS)[number];

export const SCHOOL_MAX_LENGTH = 120;
export const SUBJECT_MAX_LENGTH = 80;
export const GRADE_DIVISION_MAX_LENGTH = 60;
export const ICON_MAX_LENGTH = 40;

const INVALID_BODY = 'Datos inválidos.';
const ICON_INVALID = 'Elegí un ícono.';
const COLOR_INVALID = 'Elegí un color válido.';
const SHIFT_INVALID = 'Elegí un turno válido.';

const requiredText = (required: string, label: string, max: number) =>
  z
    .string(required)
    .trim()
    .min(1, required)
    .max(max, `${label} admite hasta ${max} caracteres.`)
    .refine(isVisibleText, TEXT_NOT_ALLOWED);

const integerBetween = (min: number, max: number, message: string) =>
  z.number(message).int(message).min(min, message).max(max, message);

/** En blanco cuenta como no cargado: queda `null`. */
const blankAsNull = z
  .string(INVALID_BODY)
  .trim()
  .transform((value) => value || null);

const fields = {
  school: requiredText('Ingresá el colegio.', 'El colegio', SCHOOL_MAX_LENGTH),
  subject: blankAsNull
    .pipe(
      z
        .string()
        .max(SUBJECT_MAX_LENGTH, `La materia admite hasta ${SUBJECT_MAX_LENGTH} caracteres.`)
        .refine(isVisibleText, TEXT_NOT_ALLOWED)
        .nullable(),
    )
    .nullable()
    .optional(),
  gradeDivision: requiredText(
    'Ingresá el año y división.',
    'El año y división',
    GRADE_DIVISION_MAX_LENGTH,
  ),
  schoolYear: integerBetween(
    MIN_SCHOOL_YEAR,
    MAX_SCHOOL_YEAR,
    `El ciclo lectivo tiene que ser un año entre ${MIN_SCHOOL_YEAR} y ${MAX_SCHOOL_YEAR}.`,
  ),
  shift: blankAsNull.pipe(z.enum(SHIFTS, SHIFT_INVALID).nullable()).nullable().optional(),
  color: z.string(COLOR_INVALID).regex(/^#[0-9A-Fa-f]{6}$/, COLOR_INVALID),
  /** Clave del catálogo de íconos, que vive en el client: acá solo se valida la forma. */
  icon: z
    .string(ICON_INVALID)
    .max(ICON_MAX_LENGTH, ICON_INVALID)
    .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, ICON_INVALID),
  nucleusCount: integerBetween(
    MIN_NUCLEUS_COUNT,
    MAX_NUCLEUS_COUNT,
    `Los núcleos tienen que ser un número entero entre ${MIN_NUCLEUS_COUNT} y ${MAX_NUCLEUS_COUNT}.`,
  ),
  passingScore: integerBetween(
    MIN_SCORE,
    MAX_SCORE,
    `La nota de aprobación tiene que ser un número entero entre ${MIN_SCORE} y ${MAX_SCORE}.`,
  ),
};

export const createCourseInputSchema = z.object(
  {
    ...fields,
    nucleusCount: fields.nucleusCount.default(DEFAULT_NUCLEUS_COUNT),
    passingScore: fields.passingScore.default(DEFAULT_PASSING_SCORE),
  },
  INVALID_BODY,
);

/** Cambios parciales: lo que no llega no se toca. */
export const updateCourseInputSchema = z.object(fields, INVALID_BODY).partial();

/** Ids de todos los cursos activos, en el orden nuevo. */
export const orderCoursesInputSchema = z.object(
  { courseIds: z.array(z.string(INVALID_BODY), INVALID_BODY) },
  INVALID_BODY,
);

/** Filtros de `GET /courses`, tal como llegan en el query string. */
export const listCoursesQuerySchema = z.object({
  school: z
    .string(INVALID_BODY)
    .trim()
    .max(SCHOOL_MAX_LENGTH, `El colegio admite hasta ${SCHOOL_MAX_LENGTH} caracteres.`)
    .refine(isVisibleText, TEXT_NOT_ALLOWED)
    .transform((value) => value || undefined)
    .optional(),
  schoolYear: z
    .string(INVALID_BODY)
    .trim()
    .transform((value) => (value ? Number(value) : undefined))
    .pipe(fields.schoolYear.optional())
    .optional(),
  archived: z
    .enum(['true', 'false'], INVALID_BODY)
    .transform((value) => value === 'true')
    .optional(),
});

export type CreateCourseInput = z.infer<typeof createCourseInputSchema>;
export type UpdateCourseInput = z.infer<typeof updateCourseInputSchema>;
export type OrderCoursesInput = z.infer<typeof orderCoursesInputSchema>;
export type ListCoursesQuery = z.infer<typeof listCoursesQuerySchema>;

export const courseSchema = z.object({
  id: z.uuid(),
  school: z.string(),
  subject: z.string().nullable(),
  gradeDivision: z.string(),
  schoolYear: z.number().int(),
  shift: z.enum(SHIFTS).nullable(),
  color: z.string(),
  icon: z.string(),
  nucleusCount: z.number().int(),
  passingScore: z.number().int(),
  /** ISO 8601. Con valor, el curso está archivado y es de solo lectura. */
  archivedAt: z.iso.datetime().nullable(),
  /** Alumnos sin archivar. */
  studentCount: z.number().int(),
});
export type Course = z.infer<typeof courseSchema>;

/** `GET`, `POST`, `PATCH`, `archive` y `restore` de un curso. */
export const courseResponseSchema = z.object({ data: z.object({ course: courseSchema }) });
export type CourseResponse = z.infer<typeof courseResponseSchema>;

/** `GET /courses` y `PUT /courses/order`, en el orden del panel. */
export const coursesResponseSchema = z.object({
  data: z.object({ courses: z.array(courseSchema) }),
});
export type CoursesResponse = z.infer<typeof coursesResponseSchema>;
