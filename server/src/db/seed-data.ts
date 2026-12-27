// Cursos, alumnos y notas inventados de las cuentas demo (local, producción y "Probar").
import { randomUUID } from 'node:crypto';
import type { CreateCourseInput } from '@gestora/shared/courses';
import { ATTEMPTS } from '@gestora/shared/grades';
import type { Executor } from '../config/db';
import { gradeValue } from '../modules/grades/grades.repository';
import * as tables from './schema/index';

const AROMOS = 'Instituto Los Aromos';
const LAPACHO = 'Colegio del Lapacho';
const RIO_MANSO = 'Escuela Media Río Manso';

interface DemoCourse extends CreateCourseInput {
  students: number;
  archived?: boolean;
}

const course = (
  school: string,
  subject: string,
  gradeDivision: string,
  shift: CreateCourseInput['shift'],
  color: string,
  icon: string,
  students: number,
  overrides: Partial<DemoCourse> = {},
): DemoCourse => ({
  school,
  subject,
  gradeDivision,
  shift,
  color,
  icon,
  students,
  schoolYear: 2027,
  nucleusCount: 8,
  passingScore: 7,
  ...overrides,
});

/** Colores de la paleta e íconos del catálogo del client. */
const COURSES: DemoCourse[] = [
  course(AROMOS, 'Matemática', '3° B', 'morning', '#b1d1ff', 'calculator', 24),
  course(AROMOS, 'Historia', '4° A', 'afternoon', '#fdc28e', 'landmark', 18),
  course(LAPACHO, 'Biología', '2° C', 'morning', '#a2e1af', 'leaf', 28),
  course(LAPACHO, 'Literatura', '5° A', 'evening', '#f3bbe6', 'feather', 15, {
    nucleusCount: 6,
    passingScore: 6,
  }),
  course(RIO_MANSO, 'Física', '6° B', 'night', '#d3c6ff', 'atom', 21),
  course(RIO_MANSO, 'Geografía', '1° A', 'afternoon', '#98dbf3', 'globe', 16, {
    schoolYear: 2026,
    archived: true,
  }),
];

// prettier-ignore
const FIRST_NAMES = [
  'Agustina', 'Bautista', 'Camila', 'Dante', 'Emilia', 'Facundo', 'Guadalupe', 'Ignacio',
  'Josefina', 'Lautaro', 'Martina', 'Nahuel', 'Olivia', 'Pedro', 'Renata', 'Santino',
  'Trinidad', 'Ulises', 'Valentina', 'Benjamín', 'Catalina', 'Thiago', 'Julieta', 'Joaquín',
  'Milagros', 'Tomás', 'Sofía', 'Matías', 'Abril', 'Ramiro', 'Pilar', 'Lisandro',
  'Candela', 'Bruno', 'Antonella', 'Genaro',
];

// prettier-ignore
const LAST_NAMES = [
  'Acosta', 'Acuña', 'Aguirre', 'Álvarez', 'Benítez', 'Bustos', 'Cabrera', 'Cardozo',
  'Domínguez', 'Escobar', 'Farías', 'Figueroa', 'Godoy', 'Gutiérrez', 'Herrera', 'Ibáñez',
  'Juárez', 'Ledesma', 'Luna', 'Maidana', 'Medina', 'Miranda', 'Muñoz', 'Navarro',
  'Núñez', 'Ojeda', 'Paz', 'Peralta', 'Quiroga', 'Ramallo', 'Ríos', 'Roldán',
  'Sosa', 'Suárez', 'Toledo', 'Urquiza', 'Vázquez', 'Vera', 'Villalba', 'Zárate',
];

/** Observaciones inventadas y solo de la escuela: nada de salud ni de familia. */
const OBSERVATIONS = [
  'Participa en clase y ayuda a sus compañeros.',
  'Entregó el trabajo práctico fuera de término.\nAcordamos una fecha nueva para el próximo.',
  'Conviene repasar los temas anteriores antes de la próxima evaluación.',
  'Trae la carpeta completa y prolija.\nSe anima a pasar al pizarrón.',
];

/** Los casilleros de cada caso, en orden (evaluación y recuperatorios), según la nota de aprobación. */
function gradeCases(passing: number): (number | 'absent')[][] {
  return [
    [passing + 1], // aprobado
    [passing, passing + 2], // aprobado y subió la nota
    [passing - 3, passing], // aprobado en el recuperatorio
    [passing - 4, passing - 2, passing - 1], // no aprobado tras las tres
    ['absent', passing + 1], // ausente y después aprobado
    ['absent'], // ausente
    ['absent', 'absent', 'absent'], // todo ausente
    [], // sin nota
    [passing - 3], // no aprobado, con recuperatorios pendientes
  ];
}

/**
 * Carga los datos inventados en la cuenta `userId`, que tiene que estar vacía; siempre iguales. Tres
 * inserciones en bloque: una demo se crea mientras alguien espera.
 */
export async function loadDemoData(
  db: Executor,
  userId: string,
): Promise<{ courses: number; students: number; grades: number }> {
  const courses: (typeof tables.courses.$inferInsert)[] = [];
  const students: (typeof tables.students.$inferInsert)[] = [];
  const grades: (typeof tables.grades.$inferInsert)[] = [];

  for (const [c, { students: size, archived, ...input }] of COURSES.entries()) {
    const courseId = randomUUID();
    // La cuenta está vacía: el lugar en el panel es el de esta lista.
    const archivedAt = archived ? new Date() : null;
    courses.push({ ...input, id: courseId, userId, position: c, archivedAt });
    const cases = gradeCases(input.passingScore);

    for (let s = 0; s < size; s += 1) {
      const studentId = randomUUID();
      // Los saltos son coprimos con el largo de cada lista: no se repiten dentro de un curso.
      students.push({
        id: studentId,
        courseId,
        firstName: FIRST_NAMES[(c * 11 + s * 7) % FIRST_NAMES.length]!,
        lastName: LAST_NAMES[(c * 7 + s * 3) % LAST_NAMES.length]!,
        // Solo a unos pocos de cada curso. En el primero arranca por el primero de la lista: es el
        // primero que abre quien prueba la app.
        observations:
          s % 7 === (c === 0 ? 0 : 1) ? OBSERVATIONS[(c + s) % OBSERVATIONS.length]! : '',
      });

      for (let nucleus = 1; nucleus <= input.nucleusCount; nucleus += 1) {
        const values = cases[(c + s + nucleus * 2) % cases.length]!;
        for (const [index, value] of values.entries()) {
          grades.push({
            studentId,
            nucleus,
            attempt: ATTEMPTS[index]!,
            ...gradeValue(value === 'absent' ? { absent: true } : { score: value }),
          });
        }
      }
    }
  }

  await db.insert(tables.courses).values(courses);
  await db.insert(tables.students).values(students);
  await db.insert(tables.grades).values(grades);
  return { courses: courses.length, students: students.length, grades: grades.length };
}
