import { gradeResponseSchema, type Attempt, type NucleusGrades } from '@gestora/shared/grades';
import type { Student } from '@gestora/shared/students';
import type { QueryClient } from '@tanstack/react-query';
import { ApiRequestError, type ApiClient } from '../../core/api/client';
import { errorMessage } from '../../core/api/errorMessage';
import { courseKeys } from '../../core/api/query';

/** Un casillero: nota, "Ausente" o vacío. */
export type CellValue = number | 'absent' | null;

export type CellRef = {
  courseId: string;
  studentId: string;
  /** Para nombrarlo en los avisos cuando su panel ya no está abierto. */
  studentName: string;
  nucleus: number;
  attempt: Attempt;
};

export type Save = CellRef & {
  key: string;
  value: CellValue;
  /** `waiting`: un 1 que todavía no se mandó, por si es un 10. */
  status: 'waiting' | 'saving' | 'saved' | 'failed';
  error?: string;
  /** Falló porque el alumno ya no existe: reintentar no sirve. */
  gone?: boolean;
};

export const cellKey = ({ studentId, nucleus, attempt }: CellRef) =>
  `${studentId}:${nucleus}:${attempt}`;

/** Cuánto espera un 1 por el 0 que lo convierte en 10. */
const WAIT_FOR_ZERO_MS = 1000;
/** Cuánto queda a la vista la marca de guardado. */
const SAVED_MS = 2500;

/**
 * Lo que falta guardar de las notas. Vive por encima de las pantallas: cambiar de alumno, cerrar el
 * panel o navegar no pierde nada.
 *
 * Los pedidos de un mismo núcleo van de a uno: así gana siempre el último valor y una respuesta
 * vieja (que trae el núcleo entero) no pisa a una nueva.
 */
export function createGradeStore(api: ApiClient, queryClient: QueryClient) {
  let saves: ReadonlyMap<string, Save> = new Map();
  const busy = new Set<string>();
  const listeners = new Set<() => void>();
  /** Los 1 que esperan: no salen hasta saber que no eran un 10. */
  const held = new Map<
    string,
    { ref: CellRef; stored: CellValue; timer: ReturnType<typeof setTimeout> }
  >();
  /** Lo que ven las pantallas: los guardados y los 1 que esperan, que cuentan como sin guardar. */
  let view = saves;
  /** Terminó la sesión o entró otra cuenta: lo que se mandara ya no podría llegar, o no es suyo. */
  let closed = false;

  function publish() {
    if (held.size === 0) view = saves;
    else {
      const next = new Map(saves);
      for (const [key, { ref }] of held) next.set(key, { ...ref, key, value: 1, status: 'waiting' });
      view = next;
    }
    listeners.forEach((listener) => listener());
  }

  function put(key: string, save: Save | null) {
    const next = new Map(saves);
    if (save) next.set(key, save);
    else next.delete(key);
    saves = next;
    publish();
  }

  /** Saca el 1 que esperaba en ese casillero, sin mandarlo. */
  function release(key: string) {
    const waiting = held.get(key);
    if (!waiting) return false;
    clearTimeout(waiting.timer);
    held.delete(key);
    return true;
  }

  const send = ({ studentId, nucleus, attempt, value }: Save) =>
    api.request(
      `/students/${encodeURIComponent(studentId)}/grades/${nucleus}/${attempt}`,
      gradeResponseSchema,
      value === null
        ? { method: 'DELETE' }
        : { method: 'PUT', body: value === 'absent' ? { absent: true } : { score: value } },
    );

  /** Escribe en la caché de alumnos el núcleo que devolvió el server. */
  async function apply({ courseId, studentId }: Save, nucleus: NucleusGrades) {
    const queryKey = courseKeys.students(courseId);
    // Una lectura en camino puede traer lo de antes: se cancela y se vuelve a pedir.
    const reading = queryClient.isFetching({ queryKey }) > 0;
    await queryClient.cancelQueries({ queryKey });
    queryClient.setQueriesData<Student[]>({ queryKey }, (students) =>
      students?.map((student) =>
        student.id === studentId
          ? {
              ...student,
              nuclei: student.nuclei.map((item) =>
                item.nucleus === nucleus.nucleus ? nucleus : item,
              ),
            }
          : student,
      ),
    );
    void queryClient.invalidateQueries({
      queryKey: courseKeys.all,
      refetchType: reading ? 'active' : 'none',
    });
  }

  async function run(studentId: string, nucleus: number) {
    const group = `${studentId}:${nucleus}`;
    if (busy.has(group)) return;
    busy.add(group);
    const pending = () =>
      [...saves.values()].find(
        (save) =>
          save.studentId === studentId && save.nucleus === nucleus && save.status === 'saving',
      );
    for (let save = pending(); save && !closed; save = pending()) {
      const { key } = save;
      try {
        await apply(save, (await send(save)).data.nucleus);
        // Si mientras tanto cambió el casillero, sigue pendiente y sale en la próxima vuelta.
        if (saves.get(key) !== save) continue;
        const saved: Save = { ...save, status: 'saved', error: undefined };
        put(key, saved);
        setTimeout(() => {
          if (saves.get(key) === saved) put(key, null);
        }, SAVED_MS);
      } catch (error) {
        if (saves.get(key) === save) {
          const gone = error instanceof ApiRequestError && error.status === 404;
          put(key, { ...save, status: 'failed', error: errorMessage(error), gone });
        }
        // El pedido pudo haber llegado, o el curso o el alumno estar archivado: se relee.
        void queryClient.invalidateQueries({ queryKey: courseKeys.all });
      }
    }
    busy.delete(group);
  }

  function start(save: Save) {
    if (closed) return;
    put(save.key, { ...save, status: 'saving', error: undefined });
    void run(save.studentId, save.nucleus);
  }

  /** `stored` es lo que el server tiene en ese casillero. */
  function save(ref: CellRef, value: CellValue, stored: CellValue) {
    const key = cellKey(ref);
    // Lo que se carga ahora reemplaza al 1 que esperaba.
    if (release(key)) publish();
    const current = saves.get(key);
    // Lo mismo que ya está en camino no sale dos veces.
    if (current?.status === 'saving' && current.value === value) return;
    // Vaciar lo que ya se ve vacío no manda nada. Una nota escrita sale siempre, aunque ya se vea:
    // la pantalla puede estar atrasada. Con una entrada, vale la suya.
    const empty = current ? current.status !== 'failed' && current.value === null : stored === null;
    if (value === null && empty) return;
    start({ ...ref, key, value, status: 'saving' });
  }

  /** Manda ya el 1 que esperaba. */
  function flush(key: string) {
    const waiting = held.get(key);
    if (waiting) save(waiting.ref, 1, waiting.stored);
  }

  return {
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    snapshot: () => view,
    save,
    /** Se escribió un 1: espera un momento por el 0 antes de guardarse. */
    hold(ref: CellRef, stored: CellValue) {
      const key = cellKey(ref);
      release(key);
      held.set(key, { ref, stored, timer: setTimeout(() => flush(key), WAIT_FOR_ZERO_MS) });
      publish();
    },
    flush,
    /** Lo que quedaba sin guardar se sigue viendo, pero no se manda. */
    close() {
      closed = true;
      for (const { timer } of held.values()) clearTimeout(timer);
    },
    flushStudent(studentId: string) {
      for (const [key, { ref }] of held) if (ref.studentId === studentId) flush(key);
    },
    retry(key: string) {
      const save = saves.get(key);
      if (save?.status === 'failed') start(save);
    },
    /** Vuelve a lo que tiene el server. */
    discard(key: string) {
      if (saves.get(key)?.status === 'failed') put(key, null);
    },
    /** Suelta, sin mandar, lo pendiente de lo que se eliminó. */
    forget(deleted: (ref: CellRef) => boolean) {
      for (const [key, { ref }] of held) if (deleted(ref)) release(key);
      saves = new Map([...saves].filter(([, save]) => !deleted(save)));
      publish();
    },
  };
}

export type GradeStore = ReturnType<typeof createGradeStore>;
