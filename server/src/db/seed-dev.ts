// Datos inventados para probar en local (`pnpm db:seed`). Rehace la cuenta demo y no toca ninguna otra.
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { CreateCourseInput } from '@gestora/shared/courses';
import { ATTEMPTS } from '@gestora/shared/grades';
import { eq } from 'drizzle-orm';
import { getDb } from '../config/db';
import { parseEnv } from '../config/env';
import { insertUser } from '../modules/auth/auth.repository';
import { hashPassword, PASSWORD_COST } from '../modules/auth/password';
import { insertCourse, setArchived } from '../modules/courses/courses.repository';
import { upsertGrade } from '../modules/grades/grades.repository';
import { insertStudent } from '../modules/students/students.repository';
import { users } from './schema/index';

export const DEMO_EMAIL = 'demo@gestora.test';
export const DEMO_PASSWORD = 'demo-gestora-2026';

/** Solo contra la base `gestor_dev` de esta máquina y nunca en producción. */
export function assertSeedAllowed(source: Record<string, string | undefined>): void {
  const refuse = (reason: string) => {
    throw new Error(`No se cargan los datos de prueba: ${reason}.`);
  };
  if (source.NODE_ENV === 'production' || source.VERCEL || source.VERCEL_ENV) {
    refuse('es un entorno de producción');
  }
  const address = parseEnv(source).DATABASE_URL;
  const url = new URL(address);
  // Los parámetros de la URL pueden reemplazar el host: no se admite ni un `?` suelto.
  if (
    !['postgres:', 'postgresql:'].includes(url.protocol) ||
    url.hostname !== 'localhost' ||
    url.pathname !== '/gestor_dev' ||
    address.includes('?')
  ) {
    refuse('la base tiene que ser gestor_dev en localhost');
  }
}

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

/** Borra la cuenta demo (con todo lo suyo) y la vuelve a armar, siempre igual. */
export async function seedDemo({ passwordCost = PASSWORD_COST } = {}): Promise<{
  courses: number;
  students: number;
  grades: number;
}> {
  const passwordHash = await hashPassword(DEMO_PASSWORD, passwordCost);
  const totals = { courses: 0, students: 0, grades: 0 };

  await getDb().transaction(async (tx) => {
    await tx.delete(users).where(eq(users.email, DEMO_EMAIL));
    const user = await insertUser(tx, { name: 'Profe Demo', email: DEMO_EMAIL, passwordHash });

    for (const [c, { students, archived, ...input }] of COURSES.entries()) {
      const courseId = await insertCourse(tx, user.id, input);
      const cases = gradeCases(input.passingScore);
      totals.courses += 1;

      for (let s = 0; s < students; s += 1) {
        // Los saltos son coprimos con el largo de cada lista: no se repiten dentro de un curso.
        const student = await insertStudent(tx, courseId, {
          firstName: FIRST_NAMES[(c * 11 + s * 7) % FIRST_NAMES.length]!,
          lastName: LAST_NAMES[(c * 7 + s * 3) % LAST_NAMES.length]!,
        });
        totals.students += 1;

        for (let nucleus = 1; nucleus <= input.nucleusCount; nucleus += 1) {
          const values = cases[(c + s + nucleus * 2) % cases.length]!;
          for (const [index, value] of values.entries()) {
            await upsertGrade(
              tx,
              { studentId: student.id, nucleus, attempt: ATTEMPTS[index]! },
              value === 'absent' ? { absent: true } : { score: value },
            );
            totals.grades += 1;
          }
        }
      }
      if (archived) await setArchived(tx, user.id, courseId);
    }
  });
  return totals;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  assertSeedAllowed(process.env);
  try {
    const { courses, students, grades } = await seedDemo();
    console.log(
      `Datos de prueba listos: ${courses} cursos, ${students} alumnos y ${grades} casilleros cargados.\n` +
        `Entrá con ${DEMO_EMAIL} / ${DEMO_PASSWORD}`,
    );
  } finally {
    await getDb().$client.end();
  }
}
