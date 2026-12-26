import { ATTEMPTS, MAX_SCORE, MIN_SCORE, type Attempt } from '@gestora/shared/grades';
import type { Student } from '@gestora/shared/students';
import { Check, CircleAlert, Ellipsis, LoaderCircle } from 'lucide-react';
import { Fragment, useEffect, useId, useRef, type KeyboardEvent } from 'react';
import { Button } from '../../core/components/Button';
import { CONTROL_CLASS } from '../../core/components/Field';
import { GradeBadge } from '../../core/components/GradeBadge';
import { unsavedText, useGradeStore, useSaves } from './gradeSaves';
import { cellKey, type CellValue, type Save } from './gradeStore';
import { studentName } from './queries';

const HEADINGS: Record<Attempt, string> = {
  exam: 'Evaluación',
  makeup_1: 'Recup. 1',
  makeup_2: 'Recup. 2',
};
const NAMES: Record<Attempt, string> = {
  exam: 'evaluación',
  makeup_1: 'recuperatorio 1',
  makeup_2: 'recuperatorio 2',
};
const WITH_ARTICLE: Record<Attempt, string> = {
  exam: 'la evaluación',
  makeup_1: 'el recuperatorio 1',
  makeup_2: 'el recuperatorio 2',
};
const SCORES = Array.from({ length: MAX_SCORE - MIN_SCORE + 1 }, (_, i) => MIN_SCORE + i);

const toText = (value: CellValue) => (value === null ? '' : String(value));
const toValue = (text: string): CellValue =>
  text === '' ? null : text === 'absent' ? 'absent' : Number(text);

type Entry = Student['nuclei'][number]['attempts'][Attempt];
const storedValue = (entry: Entry): CellValue =>
  entry === null ? null : entry.absent ? 'absent' : entry.score;

/** Flechas y Enter: cuántas filas y columnas se mueve el foco. */
const MOVES: Record<string, [number, number]> = {
  ArrowUp: [-1, 0],
  ArrowDown: [1, 0],
  ArrowLeft: [0, -1],
  ArrowRight: [0, 1],
  Enter: [1, 0],
};

/** El aviso de un fallo aparece debajo de su fila: que no quede tapado por el pie del panel. */
const reveal = (node: HTMLElement | null) => {
  node?.scrollIntoView?.({ block: 'nearest' });
};

/** Re Pág y Av Pág: el mismo casillero del alumno anterior o siguiente. */
const STEPS: Record<string, -1 | 1> = { PageUp: -1, PageDown: 1 };

/**
 * Un casillero. Es un `<select>` nativo (en el teléfono abre la lista del sistema) al que se le
 * puede escribir: el número, A para ausente y Suprimir para vaciar.
 */
function GradeCell({
  id,
  read,
  label,
  position,
  value,
  status,
  optional,
  onCommit,
  onOne,
  onLeave,
  onMove,
  onStep,
  onFocus,
}: {
  /** De quién y cuál es: cambia al pasar de alumno, aunque el `<select>` sea el mismo. */
  id: string;
  /** Lo que tiene ahora, aunque todavía no se haya pintado. */
  read: () => CellValue;
  label: string;
  position: string;
  value: CellValue;
  status?: Save['status'];
  optional: boolean;
  onCommit: (value: CellValue) => void;
  /** Un 1 puede ser el comienzo de un 10: no se guarda todavía. */
  onOne: () => void;
  /** Se sale del casillero: lo que esperaba se guarda. */
  onLeave: () => void;
  onMove: (rows: number, columns: number) => void;
  onStep: (offset: -1 | 1) => void;
  onFocus: () => void;
}) {
  /** Donde lo último que escribió fue un 1: ahí un 0 lo vuelve 10, ya guardado o no. */
  const typedOne = useRef<string>(undefined);
  const hintId = useId();
  const showHint = optional && value === null;

  const onKeyDown = (event: KeyboardEvent<HTMLSelectElement>) => {
    // Alt+flecha y Espacio abren la lista.
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const { key } = event;
    const afterOne = typedOne.current === id;
    if (key !== 'Shift') typedOne.current = key === '1' ? id : undefined;

    if (/^[0-9]$/.test(key)) {
      if (key === '1') onOne();
      else if (key !== '0') onCommit(Number(key));
      // Un 0 solo no es una nota; detrás del 1 que acaba de escribir, es un 10.
      // El 0 puede llegar antes de que la pantalla muestre el 1: se lee lo que hay ahora.
      else if (afterOne && read() === 1) onCommit(MAX_SCORE);
    } else if (key === 'a' || key === 'A') onCommit('absent');
    else if (key === 'Delete' || key === 'Backspace') onCommit(null);
    else if (MOVES[key]) {
      const [rows, columns] = MOVES[key];
      onLeave();
      onMove(key === 'Enter' && event.shiftKey ? -rows : rows, columns);
    } else if (STEPS[key]) {
      onLeave();
      onStep(STEPS[key]);
      // El navegador cambiaría la nota (y la guardaría) con Inicio y Fin: no hacen nada.
    } else if (key !== 'Home' && key !== 'End') return;
    event.preventDefault();
  };

  return (
    <div className="relative">
      <select
        aria-label={label}
        aria-describedby={showHint ? hintId : undefined}
        aria-invalid={status === 'failed' || undefined}
        data-cell={position}
        data-state={status}
        value={toText(value)}
        onChange={(event) => {
          typedOne.current = undefined;
          onCommit(toValue(event.target.value));
        }}
        onKeyDown={onKeyDown}
        onBlur={() => {
          typedOne.current = undefined;
          onLeave();
        }}
        onFocus={onFocus}
        // Con mouse alcanza con 36px y entran los ocho núcleos; con el dedo, 44px.
        className={`${CONTROL_CLASS} pointer-fine:min-h-9 appearance-none px-1! text-center font-bold tabular-nums [text-align-last:center] aria-invalid:border-2 ${
          showHint ? 'border-dashed border-rule!' : ''
        }`}
      >
        <option value="">&nbsp;</option>
        {SCORES.map((score) => (
          <option key={score} value={score}>
            {score}
          </option>
        ))}
        <option value="absent">Ausente</option>
      </select>
      {showHint && (
        <span
          id={hintId}
          className="pointer-events-none absolute inset-0 flex items-center justify-center text-xs text-muted"
        >
          Opcional
        </span>
      )}
      {status && (
        <span aria-hidden className="pointer-events-none absolute top-0.5 right-0.5">
          {status === 'waiting' && <Ellipsis className="size-3.5 text-muted" />}
          {status === 'saving' && (
            <LoaderCircle className="size-3.5 animate-spin text-muted motion-reduce:animate-none" />
          )}
          {status === 'saved' && <Check className="size-3.5 text-pass" strokeWidth={3} />}
          {status === 'failed' && <CircleAlert className="size-3.5 text-fail" />}
        </span>
      )}
    </div>
  );
}

/** Las notas de un alumno, casillero por casillero; cada uno se guarda solo. */
export function GradeGrid({
  student,
  readOnly,
  onStep,
  onCellFocus,
}: {
  student: Student;
  readOnly: boolean;
  onStep: (offset: -1 | 1) => void;
  /** `fila-columna` del casillero donde está el foco. */
  onCellFocus: (position: string) => void;
}) {
  const store = useGradeStore();
  const saves = useSaves().filter((save) => save.studentId === student.id);
  const byKey = new Map(saves.map((save) => [save.key, save]));
  const failed = saves.filter((save) => save.status === 'failed');
  const saving = saves.some((save) => save.status === 'saving');
  const waiting = saves.some((save) => save.status === 'waiting');
  // Al cerrar el panel o pasar de alumno, un 1 que esperaba se guarda.
  useEffect(() => () => store.flushStudent(student.id), [store, student.id]);
  const table = useRef<HTMLTableElement>(null);
  const captionId = useId();

  const move = (row: number, column: number) =>
    table.current?.querySelector<HTMLElement>(`[data-cell="${row}-${column}"]`)?.focus();

  return (
    <section aria-labelledby={captionId}>
      <div className="mb-2 flex min-h-7 flex-wrap items-center justify-between gap-x-3">
        <h3 id={captionId} className="text-base font-bold">
          Notas por núcleo
        </h3>
        {!readOnly && (
          <p
            role="status"
            className={`text-sm ${failed.length ? 'font-semibold text-fail' : 'text-muted'}`}
          >
            {saving
              ? 'Guardando…'
              : failed.length
                ? `${unsavedText(failed.length)}.`
                : waiting
                  ? 'Todavía sin guardar…'
                  : 'Las notas se guardan solas.'}
          </p>
        )}
      </div>
      {!readOnly && (
        <div className="flex flex-wrap items-center text-sm has-[button]:mb-2">
          {failed.length > 1 && (
            <Button variant="quiet" onClick={() => failed.forEach((save) => store.retry(save.key))}>
              Reintentar todas
            </Button>
          )}
        </div>
      )}
      <table ref={table} aria-labelledby={captionId} className="w-full table-fixed border-collapse">
        <thead>
          <tr className="text-xs text-muted">
            <th scope="col" className="w-22 pb-1 text-left font-semibold">
              Núcleo
            </th>
            {ATTEMPTS.map((attempt) => (
              <th key={attempt} scope="col" className="px-0.5 pb-1 text-center font-semibold">
                {HEADINGS[attempt]}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {student.nuclei.map((nucleus, row) => (
            <Fragment key={nucleus.nucleus}>
              <tr className="border-t border-rule">
                <th scope="row" className="py-0.5 text-left">
                  <span className="flex items-center gap-1.5">
                    <span className="w-5 text-right text-sm font-bold tabular-nums">
                      {nucleus.nucleus}
                    </span>
                    <GradeBadge grade={nucleus.final} />
                  </span>
                </th>
                {ATTEMPTS.map((attempt, column) => {
                  const ref = {
                    courseId: student.courseId,
                    studentId: student.id,
                    studentName: studentName(student),
                    nucleus: nucleus.nucleus,
                    attempt,
                  };
                  const stored = storedValue(nucleus.attempts[attempt]);
                  const save = byKey.get(cellKey(ref));
                  // Lo pendiente o fallido se sigue mostrando, marcado. En solo lectura no hay
                  // marca: ahí va únicamente lo guardado.
                  const value = save && !readOnly ? save.value : stored;
                  return (
                    <td key={attempt} className="px-0.5 py-0.5 text-center">
                      {readOnly ? (
                        <span className="flex min-h-11 items-center justify-center text-base tabular-nums pointer-fine:min-h-9">
                          {value === null ? (
                            <GradeBadge grade={{ status: 'none' }} />
                          ) : value === 'absent' ? (
                            'Ausente'
                          ) : (
                            value
                          )}
                        </span>
                      ) : (
                        <GradeCell
                          id={cellKey(ref)}
                          read={() => {
                            const live = store.snapshot().get(cellKey(ref));
                            return live ? live.value : stored;
                          }}
                          label={`Núcleo ${nucleus.nucleus}, ${NAMES[attempt]}`}
                          position={`${row}-${column}`}
                          value={value}
                          status={save?.status}
                          optional={attempt !== 'exam' && nucleus.final.status === 'passed'}
                          onCommit={(next) => store.save(ref, next, stored)}
                          onOne={() => store.hold(ref, stored)}
                          onLeave={() => store.flush(cellKey(ref))}
                          onMove={(rows, columns) => move(row + rows, column + columns)}
                          onStep={onStep}
                          onFocus={() => onCellFocus(`${row}-${column}`)}
                        />
                      )}
                    </td>
                  );
                })}
              </tr>
              {failed
                .filter((save) => save.nucleus === nucleus.nucleus)
                .map((save) => (
                  <tr key={save.key}>
                    <td colSpan={ATTEMPTS.length + 1} className="pb-2">
                      <div ref={reveal} role="alert" className="rounded-field bg-fail-soft px-3 py-2 text-sm">
                        <p className="font-semibold text-fail">
                          No se guardó {WITH_ARTICLE[save.attempt]} del núcleo {save.nucleus}.{' '}
                          {save.error}
                        </p>
                        <div className="mt-1 flex flex-wrap gap-2">
                          {!readOnly && (
                            <Button variant="secondary" onClick={() => store.retry(save.key)}>
                              Reintentar
                            </Button>
                          )}
                          <Button variant="quiet" onClick={() => store.discard(save.key)}>
                            Descartar
                          </Button>
                        </div>
                      </div>
                    </td>
                  </tr>
                ))}
            </Fragment>
          ))}
        </tbody>
      </table>
      {/* Debajo de la tabla: arriba apretaba los encabezados. */}
      {!readOnly && (
        <p className="mt-3 text-xs text-muted max-lg:hidden">
          Escribí la nota, A para ausente y Suprimir para borrar. Enter baja, Tab sigue al costado.
          Av Pág y Re Pág pasan al alumno siguiente o anterior en el mismo casillero.
        </p>
      )}
    </section>
  );
}
