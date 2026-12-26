import type { Course } from '@gestora/shared/courses';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { ConfirmDialog } from '../../core/components/ConfirmDialog';
import { CourseFormPanel } from './CourseFormPanel';

type Target = { id: string; course?: Course };

/**
 * El panel de crear o editar de una pantalla. Con cambios sin guardar, cerrarlo, abrir otro o
 * seguir un enlace pregunta antes. (El botón "atrás" del navegador no pasa por acá.)
 */
export function useCourseForm(onSaved: (message: string) => void, onOpen: () => void) {
  const [target, setTarget] = useState<Target | null>(null);
  const [leaving, setLeaving] = useState<(() => void) | null>(null);
  const dirty = useRef(false);
  const navigate = useNavigate();
  const onDirtyChange = useCallback((value: boolean) => {
    dirty.current = value;
  }, []);

  /** Ejecuta `action` cuando no queda nada por perder. */
  const leave = (action: () => void) => {
    if (dirty.current) setLeaving(() => action);
    else action();
  };

  useEffect(() => {
    if (!target) return;
    // En captura, antes de que el enlace navegue.
    const onClick = (event: MouseEvent) => {
      if (!dirty.current || event.button !== 0) return;
      if (event.metaKey || event.ctrlKey || event.shiftKey) return;
      const link = event.target instanceof Element ? event.target.closest('a[href]') : null;
      if (!link || link.closest('[data-side-panel]')) return;
      event.preventDefault();
      const href = link.getAttribute('href')!;
      setLeaving(() => () => {
        setTarget(null);
        navigate(href);
      });
    };
    document.addEventListener('click', onClick, true);
    return () => document.removeEventListener('click', onClick, true);
  }, [target, navigate]);

  const panel = target && (
    <>
      <CourseFormPanel
        key={target.id}
        course={target.course}
        onDirtyChange={onDirtyChange}
        onClose={() => leave(() => setTarget(null))}
        onSaved={() => {
          setTarget((shown) => (shown?.id === target.id ? null : shown));
          onSaved(target.course ? 'Cambios guardados.' : 'Curso creado.');
        }}
      />
      <ConfirmDialog
        open={leaving !== null}
        title="¿Descartar los cambios?"
        description="Lo que escribiste en el formulario no se guardó."
        confirmLabel="Descartar"
        onCancel={() => setLeaving(null)}
        onConfirm={() => {
          dirty.current = false;
          setLeaving(null);
          leaving?.();
        }}
      />
    </>
  );

  return {
    panel,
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
