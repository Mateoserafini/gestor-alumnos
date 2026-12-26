import { FolderPlus, Plus } from 'lucide-react';
import { useState } from 'react';
import { Button } from '../core/components/Button';
import { CourseCard } from '../core/components/CourseCard';
import { EmptyState } from '../core/components/EmptyState';
import { SelectField } from '../core/components/SelectField';
import { COURSES } from './fixtures';

export function CoursesScreen({ empty = false }: { empty?: boolean }) {
  const [school, setSchool] = useState('');
  const schools = [...new Set(COURSES.map((course) => course.school))].sort();
  const courses = COURSES.filter((course) => !school || course.school === school);

  return (
    <>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <h2 className="text-2xl font-bold">Tus cursos</h2>
        {!empty && (
          <div className="flex flex-wrap items-end gap-3 max-sm:w-full">
            <div className="w-56 max-sm:w-full">
              <SelectField
                label="Colegio"
                value={school}
                onChange={(event) => setSchool(event.target.value)}
              >
                <option value="">Todos los colegios</option>
                {schools.map((name) => (
                  <option key={name}>{name}</option>
                ))}
              </SelectField>
            </div>
            <div className="w-32 max-sm:flex-1">
              <SelectField label="Ciclo lectivo" defaultValue="2027">
                <option>2027</option>
                <option>2026</option>
              </SelectField>
            </div>
            <Button icon={Plus}>Crear curso</Button>
          </div>
        )}
      </div>

      {empty ? (
        <EmptyState
          icon={FolderPlus}
          title="Todavía no tenés cursos"
          action={<Button icon={Plus}>Crear curso</Button>}
        >
          Creá el primero y va a aparecer acá como una carpeta, con el color y el ícono que elijas.
        </EmptyState>
      ) : (
        <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {courses.map(({ id, ...course }) => (
            <li key={id} className="flex">
              <CourseCard {...course} to="?pantalla=curso" className="w-full" />
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
