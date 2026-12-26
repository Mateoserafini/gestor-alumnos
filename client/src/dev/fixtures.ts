// Datos inventados para /_diseno. Nada de esto es de una persona o un colegio real.
import type { Shift } from '@gestora/shared/courses';
import { finalGrade, type GradeEntry } from '@gestora/shared/grades';
import { COURSE_COLORS } from '../core/design/courseColors';

export type DemoCourse = {
  id: number;
  school: string;
  subject: string;
  gradeDivision: string;
  schoolYear: number;
  shift: Shift;
  color: string;
  icon: string;
};

const color = (name: (typeof COURSE_COLORS)[number]['name']) =>
  COURSE_COLORS.find((entry) => entry.name === name)!.value;

function course(
  id: number,
  gradeDivision: string,
  subject: string,
  school: string,
  shift: Shift,
  colorName: (typeof COURSE_COLORS)[number]['name'],
  icon: string,
): DemoCourse {
  return {
    id,
    gradeDivision,
    subject,
    school,
    shift,
    icon,
    color: color(colorName),
    schoolYear: 2027,
  };
}

export const COURSES = [
  course(1, '3° B', 'Matemática', 'Colegio del Aromo', 'morning', 'Celeste', 'calculator'),
  course(2, '4° A', 'Matemática', 'Colegio del Aromo', 'morning', 'Verde', 'ruler'),
  course(3, '2° C', 'Física', 'Instituto Los Álamos', 'afternoon', 'Lavanda', 'atom'),
  course(4, '5° 1ª', 'Química', 'Escuela Técnica N° 99', 'afternoon', 'Naranja', 'flask'),
  course(5, '1° A', 'Matemática', 'Instituto Los Álamos', 'morning', 'Mostaza', 'star'),
  course(6, '6° B', 'Estadística', 'Colegio Río Claro', 'evening', 'Ciruela', 'coins'),
  course(7, '3° D', 'Informática', 'Escuela Técnica N° 99', 'night', 'Menta', 'laptop'),
  course(8, '2° A', 'Geometría', 'Colegio Río Claro', 'morning', 'Coral', 'graduation-cap'),
];

export const NUCLEI = [1, 2, 3, 4, 5, 6, 7, 8];
export const PASSING_SCORE = 7;

/** Un casillero del formulario: vacío, "1" a "10" o "absent". */
export type Cell = string;
export type NucleusCells = [Cell, Cell, Cell];
export type DemoStudent = {
  id: number;
  firstName: string;
  lastName: string;
  cells: NucleusCells[];
};

// "4 7" = evaluación 4 y recuperatorio 1 con 7; "A" = ausente.
function student(id: number, lastName: string, firstName: string, grades: string[]): DemoStudent {
  const cells = NUCLEI.map((_, index) => {
    const [exam = '', first = '', second = ''] = (grades[index] ?? '')
      .split(' ')
      .map((value) => (value === 'A' ? 'absent' : value));
    return [exam, first, second] as NucleusCells;
  });
  return { id, lastName, firstName, cells };
}

export const STUDENTS = [
  student(1, 'Acosta', 'Lucía', ['8', '7 9', '4 7', '10', '9']),
  student(2, 'Benítez', 'Tomás', ['3 5 6', 'A 8', '6 7', '4', 'A']),
  student(3, 'Cabrera', 'Martina', ['9', '10', '8', '9', '10', '8']),
  student(4, 'Domínguez', 'Bruno', ['A', '5 A', '7', '6 8']),
  student(5, 'Ferreyra', 'Juana', ['7', '8', '7', '7', '8']),
  student(6, 'Giménez', 'Santino', ['4 7', '2 4 5', '6', 'A A', '7']),
  student(7, 'Ledesma', 'Camila', ['10', '9', '10', '9', '10']),
  student(8, 'Medina', 'Joaquín', ['6 6 7', '8', '5', '7']),
  student(9, 'Ojeda', 'Valentina', ['8', '6 9', '9', '8', '6']),
  student(10, 'Quiroga', 'Mateo', ['5 8', '7', '', '3 A']),
];

export function toEntries(cells: NucleusCells): GradeEntry[] {
  return cells
    .filter((cell) => cell !== '')
    .map((cell) =>
      cell === 'absent' ? { score: null, absent: true } : { score: Number(cell), absent: false },
    );
}

export const nucleusFinal = (cells: NucleusCells) => finalGrade(toEntries(cells), PASSING_SCORE);
