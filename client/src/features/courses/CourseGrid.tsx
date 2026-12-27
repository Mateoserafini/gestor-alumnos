import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type Announcements,
  type DragEndEvent,
  type UniqueIdentifier,
} from '@dnd-kit/core';
import {
  arrayMove,
  rectSortingStrategy,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import type { Course } from '@gestora/shared/courses';
import { GripVertical } from 'lucide-react';
import { useRef, type ReactNode } from 'react';
import { CourseCard } from '../../core/components/CourseCard';
import { courseName } from './courseName';
import { folderProps } from './folderProps';
import { COURSE_GRID } from './states';

const INSTRUCTIONS = {
  draggable:
    'Para mover este curso, apretá Espacio o Enter. Movelo con las flechas, apretá Espacio o Enter para soltarlo, o Escape para cancelar.',
};

type CourseGridProps = {
  courses: Course[];
  /** Tiene más de un curso, aunque el filtro muestre menos. */
  sortable: boolean;
  /** Los ids de los que se ven, en su orden nuevo. */
  onMove: (courseIds: string[]) => void;
  action: (course: Course) => ReactNode;
};

/** Las carpetas del panel. Se ordenan arrastrando desde su agarradera. */
export function CourseGrid({ courses, sortable, onMove, action }: CourseGridProps) {
  const sensors = useSensors(
    // Unos píxeles de margen: un toque o un clic en la agarradera no es arrastrar.
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
      // El desplazamiento por código no lo frena el CSS de "reducir movimiento".
      scrollBehavior: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
        ? 'auto'
        : 'smooth',
    }),
  );
  /** Recién levantada está sobre sí misma: eso no se anuncia como un movimiento. */
  const moved = useRef(false);

  if (!sortable) {
    return (
      <ul className={COURSE_GRID}>
        {courses.map((course) => (
          <li key={course.id} className="flex">
            <CourseCard
              {...folderProps(course)}
              to={`/courses/${course.id}`}
              className="w-full"
              action={action(course)}
            />
          </li>
        ))}
      </ul>
    );
  }

  const ids = courses.map((course) => course.id);
  const indexOf = (id: UniqueIdentifier) => ids.indexOf(String(id));
  const name = (id: UniqueIdentifier) => {
    const course = courses[indexOf(id)];
    return course ? courseName(course) : 'El curso';
  };
  const place = (id: UniqueIdentifier) => `${indexOf(id) + 1} de ${ids.length}`;

  const announcements: Announcements = {
    onDragStart({ active }) {
      moved.current = false;
      return `Levantaste ${name(active.id)}, posición ${place(active.id)}.`;
    },
    onDragOver({ active, over }) {
      if (!over || (over.id === active.id && !moved.current)) return undefined;
      moved.current = true;
      return `${name(active.id)} pasa a la posición ${place(over.id)}.`;
    },
    onDragEnd: ({ active, over }) =>
      `${name(active.id)} quedó en la posición ${place(over?.id ?? active.id)}.`,
    onDragCancel: ({ active }) =>
      `Cancelaste. ${name(active.id)} volvió a la posición ${place(active.id)}.`,
  };

  function drop({ active, over }: DragEndEvent) {
    if (!over || over.id === active.id) return;
    onMove(arrayMove(ids, indexOf(active.id), indexOf(over.id)));
  }

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      accessibility={{ screenReaderInstructions: INSTRUCTIONS, announcements }}
      onDragEnd={drop}
    >
      <SortableContext items={ids} strategy={rectSortingStrategy}>
        <ul className={COURSE_GRID}>
          {courses.map((course) => (
            <SortableCourse
              key={course.id}
              course={course}
              movable={courses.length > 1}
              action={action(course)}
            />
          ))}
        </ul>
      </SortableContext>
    </DndContext>
  );
}

function SortableCourse({
  course,
  movable,
  action,
}: {
  course: Course;
  movable: boolean;
  action: ReactNode;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id: course.id,
    attributes: { roleDescription: 'curso que se puede mover' },
  });

  return (
    <li
      ref={setNodeRef}
      // Solo traslada: las carpetas no tienen todas el mismo alto y no tienen que estirarse.
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={`relative flex ${isDragging ? 'z-20' : ''}`}
    >
      <CourseCard
        {...folderProps(course)}
        to={`/courses/${course.id}`}
        className={`w-full ${isDragging ? 'scale-102' : ''}`}
        action={action}
        handle={
          movable && (
            <button
              ref={setActivatorNodeRef}
              type="button"
              {...attributes}
              {...listeners}
              aria-label={`Mover ${courseName(course)}`}
              title="Arrastrar para mover"
              onKeyDown={(event) => {
                // Escape cancela el movimiento y no tiene que cerrar además el panel abierto.
                if (isDragging && event.key === 'Escape') event.preventDefault();
                listeners?.onKeyDown?.(event);
              }}
              // touch-none solo acá: el dedo sigue desplazando la página en el resto.
              className="course-face absolute top-6.5 right-2 flex size-11 cursor-grab touch-none items-center justify-center rounded-field select-none hovered:brightness-92 active:cursor-grabbing"
            >
              <GripVertical aria-hidden className="size-5" />
            </button>
          )
        }
      />
    </li>
  );
}
