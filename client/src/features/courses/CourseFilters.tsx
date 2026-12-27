import { SelectField } from '../../core/components/SelectField';
import type { useCourseFilters } from './useCourseFilters';

/** Un selector por cada dato en el que sus cursos difieren. */
export function CourseFilters({ filters }: { filters: ReturnType<typeof useCourseFilters> }) {
  const { schools, years, school, year, set } = filters;
  if (schools.length < 2 && years.length < 2) return null;
  return (
    <div className="flex flex-wrap items-end gap-3 max-sm:w-full">
      {schools.length > 1 && (
        <div className="w-56 max-sm:w-full">
          <SelectField
            label="Colegio"
            value={school}
            onChange={(event) => set('colegio', event.target.value)}
          >
            <option value="">Todos los colegios</option>
            {schools.map((name) => (
              <option key={name}>{name}</option>
            ))}
          </SelectField>
        </div>
      )}
      {years.length > 1 && (
        <div className="w-32 max-sm:flex-1">
          <SelectField
            label="Ciclo lectivo"
            value={year}
            onChange={(event) => set('ciclo', event.target.value)}
          >
            <option value="">Todos</option>
            {years.map((value) => (
              <option key={value}>{value}</option>
            ))}
          </SelectField>
        </div>
      )}
    </div>
  );
}
