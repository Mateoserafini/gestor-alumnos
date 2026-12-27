import type { Course } from '@gestora/shared/courses';
import { useSearchParams } from 'react-router';

export type CourseFilter = 'colegio' | 'ciclo';

/** Filtros del panel por colegio y ciclo lectivo, guardados en la dirección. */
export function useCourseFilters(courses: Course[]) {
  const [params, setParams] = useSearchParams();
  const schools = [...new Set(courses.map((course) => course.school))].sort((a, b) =>
    a.localeCompare(b, 'es'),
  );
  const years = [...new Set(courses.map((course) => String(course.schoolYear)))].sort().reverse();

  /** Lo que pide la dirección, si es de sus cursos. */
  const asked = (name: CourseFilter, options: string[]) => {
    const value = params.get(name);
    return value && options.includes(value) ? value : '';
  };
  const askedSchool = asked('colegio', schools);
  const askedYear = asked('ciclo', years);
  // Sin entre qué elegir no hay filtro.
  const school = schools.length > 1 ? askedSchool : '';
  const year = years.length > 1 ? askedYear : '';

  // Reemplaza la entrada del historial: "atrás" sale del panel, no deshace filtros.
  const change = (edit: (next: URLSearchParams) => void) =>
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        edit(next);
        return next;
      },
      { replace: true },
    );

  return {
    schools,
    years,
    school,
    year,
    active: !!(school || year),
    visible: courses.filter(
      (course) => (!school || course.school === school) && (!year || String(course.schoolYear) === year),
    ),
    /**
     * Si este curso, recién guardado, queda afuera. Mira también un filtro que todavía no tenía
     * entre qué elegir: con este curso puede empezar a tenerlo.
     */
    hides: (course: Course) =>
      (!!askedSchool && course.school !== askedSchool) ||
      (!!askedYear && String(course.schoolYear) !== askedYear),
    set: (name: CourseFilter, value: string) =>
      change((next) => (value ? next.set(name, value) : next.delete(name))),
    clear: () =>
      change((next) => {
        next.delete('colegio');
        next.delete('ciclo');
      }),
  };
}
