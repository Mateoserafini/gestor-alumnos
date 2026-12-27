import type { Course } from '@gestora/shared/courses';
import { useState } from 'react';
import { useUnsaved } from '../../core/navigation/unsaved';
import { CourseFormPanel } from './CourseFormPanel';

type Target = { id: string; course?: Course };

/**
 * El panel de crear o editar de una pantalla. Con cambios sin guardar, cerrarlo, abrir otro o
 * salir de la pantalla pregunta antes (`core/navigation/unsaved`).
 */
export function useCourseForm(
  onSaved: (message: string, course: Course) => void,
  onOpen: () => void,
) {
  const [target, setTarget] = useState<Target | null>(null);
  const [dirty, setDirty] = useState(false);
  /** Ejecuta `action` cuando no queda nada por perder. */
  const leave = useUnsaved({ when: dirty });

  const panel = target && (
    <CourseFormPanel
      key={target.id}
      course={target.course}
      onDirtyChange={setDirty}
      onClose={() => leave(() => setTarget(null))}
      onSaved={(saved) => {
        setTarget((shown) => (shown?.id === target.id ? null : shown));
        onSaved(target.course ? 'Cambios guardados.' : 'Curso creado.', saved);
      }}
    />
  );

  return {
    panel,
    isOpen: target !== null,
    /** Sin curso, abre el de crear. */
    open(course?: Course) {
      const id = course?.id ?? 'new';
      if (target?.id === id) return;
      leave(() => {
        // Un aviso flotante taparía los botones del panel en el teléfono.
        onOpen();
        setTarget({ id, course });
      });
    },
    /** Cierra el formulario antes de hacer otra cosa. */
    closeThen(action: () => void) {
      leave(() => {
        setTarget(null);
        action();
      });
    },
  };
}
