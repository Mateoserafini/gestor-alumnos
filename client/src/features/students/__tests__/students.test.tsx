import type { Course } from '@gestora/shared/courses';
import { ATTEMPTS, finalGrade, type Attempt } from '@gestora/shared/grades';
import type { Student } from '@gestora/shared/students';
import { QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useLocation, useNavigate } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppRoutes } from '../../../app/AppRoutes';
import { createQueryClient } from '../../../core/api/query';
import { deferred, failure, fakeApi, json, noSession, session } from '../../../test/fakeApi';
import { TestRouter } from '../../../test/TestRouter';
import { AuthProvider, SESSION_CHANNEL } from '../../auth/AuthProvider';

// Todo inventado.
const COURSE_ID = '9c2f0a3e-1b7d-4c55-8e0a-2d9f6b1a4c01';
const uuid = (n: number) => `5b1e7a10-2222-4aaa-8bbb-${String(n).padStart(12, '0')}`;
const ANA = uuid(1);
const BRUNO = uuid(2);
const COURSE_PATH = `/courses/${COURSE_ID}`;
const studentPath = (id: string) => `${COURSE_PATH}/students/${id}`;

const course = (changes: Partial<Course> = {}): Course => ({
  id: COURSE_ID,
  school: 'Colegio del Aromo',
  subject: 'Matemática',
  gradeDivision: '3° B',
  schoolYear: 2027,
  shift: 'morning',
  color: '#98dbf3',
  icon: 'calculator',
  nucleusCount: 3,
  passingScore: 7,
  archivedAt: null,
  studentCount: 2,
  ...changes,
});

type Cells = Partial<Record<`${number}/${Attempt}`, number | 'absent'>>;
type Row = {
  id: string;
  firstName: string;
  lastName: string;
  archived: boolean;
  cells: Cells;
  observations?: string;
};

const row = (id: string, firstName: string, lastName: string, cells: Cells = {}): Row => ({
  id,
  firstName,
  lastName,
  cells,
  archived: false,
});

function nucleus(student: Row, number: number) {
  const entries = ATTEMPTS.map((attempt) => {
    const value = student.cells[`${number}/${attempt}`];
    if (value === undefined) return [attempt, null] as const;
    return [
      attempt,
      value === 'absent' ? { score: null, absent: true } : { score: value, absent: false },
    ] as const;
  });
  return {
    nucleus: number,
    attempts: Object.fromEntries(entries) as Student['nuclei'][number]['attempts'],
    final: finalGrade(
      entries.flatMap(([, entry]) => (entry ? [entry] : [])),
      7,
    ),
  };
}

const toStudent = (student: Row): Student => ({
  id: student.id,
  courseId: COURSE_ID,
  firstName: student.firstName,
  lastName: student.lastName,
  archivedAt: student.archived ? '2027-03-01T10:00:00.000Z' : null,
  nuclei: [1, 2, 3].map((number) => nucleus(student, number)),
});

/** Un alumno solo (no en la lista): con sus observaciones. */
const one = (student: Row, status = 200) =>
  json(status, {
    data: { student: { ...toStudent(student), observations: student.observations ?? '' } },
  });
const sentBody = (init: RequestInit) => JSON.parse(String(init.body)) as Record<string, never>;

type User = ReturnType<typeof userEvent.setup>;
type Intercept = (path: string, init: RequestInit) => Response | Promise<Response> | undefined;

function Probe() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  return (
    <>
      <span data-testid="location">{pathname}</span>
      <button type="button" onClick={() => void navigate(-1)}>
        atrás del navegador
      </button>
    </>
  );
}

function setup({
  students = [
    row(ANA, 'Ana', 'Acosta', { '1/exam': 8 }),
    row(BRUNO, 'Bruno', 'Benítez'),
  ],
  path = COURSE_PATH,
  entries,
  courseChanges = {},
}: {
  students?: Row[];
  path?: string;
  entries?: string[];
  courseChanges?: Partial<Course>;
} = {}) {
  // Lo que una prueba quiere contestar distinto; `undefined` sigue con el server falso.
  const control: { intercept: Intercept } = { intercept: () => undefined };
  const list = (archived: boolean) =>
    json(200, {
      data: {
        students: students
          .filter((student) => student.archived === archived)
          .sort((a, b) => a.lastName.localeCompare(b.lastName, 'es'))
          .map(toStudent),
      },
    });

  function register(handlers: Record<string, (init: RequestInit) => Response | Promise<Response>>) {
    const route = (route: string, handler: (init: RequestInit) => Response) => {
      handlers[route] = (init) => control.intercept(route, init) ?? handler(init);
    };
    route(`${COURSE_PATH}/students`, (init) => {
      if (init.method !== 'POST') return list(false);
      const input = sentBody(init) as unknown as { firstName: string; lastName: string };
      const added = row(uuid(students.length + 1), input.firstName, input.lastName);
      students.push(added);
      register(handlers);
      return one(added, 201);
    });
    route(`${COURSE_PATH}/students?archived=true`, () => list(true));
    for (const student of students) {
      route(`/students/${student.id}`, (init) => {
        if (init.method === 'DELETE') {
          students.splice(students.indexOf(student), 1);
          return json(204);
        }
        if (init.method === 'PATCH') Object.assign(student, sentBody(init));
        return one(student);
      });
      route(`/students/${student.id}/archive`, () => {
        student.archived = true;
        return one(student);
      });
      route(`/students/${student.id}/restore`, () => {
        student.archived = false;
        return one(student);
      });
      for (const number of [1, 2, 3]) {
        for (const attempt of ATTEMPTS) {
          route(`/students/${student.id}/grades/${number}/${attempt}`, (init) => {
            if (init.method === 'DELETE') delete student.cells[`${number}/${attempt}`];
            else {
              const input = sentBody(init) as unknown as { score?: number };
              student.cells[`${number}/${attempt}`] = input.score ?? 'absent';
            }
            return json(200, { data: { nucleus: nucleus(student, number) } });
          });
        }
      }
    }
  }

  const fake = fakeApi({
    '/auth/refresh': () => session(),
    '/courses': () => json(200, { data: { courses: [course(courseChanges)] } }),
    '/courses?archived=true': () => json(200, { data: { courses: [] } }),
    [COURSE_PATH]: () => json(200, { data: { course: course(courseChanges) } }),
  });
  register(fake.handlers);
  vi.stubGlobal('fetch', fake.fetch);
  const queryClient = createQueryClient();
  queryClient.getDefaultOptions().queries!.retryDelay = 0;
  render(
    <QueryClientProvider client={queryClient}>
      <TestRouter initialEntries={entries ?? [path]}>
        <AuthProvider>
          <AppRoutes />
          <Probe />
        </AuthProvider>
      </TestRouter>
    </QueryClientProvider>,
  );

  const writes = (route: string) =>
    fake
      .calls(route)
      .filter(([, init]) => (init?.method ?? 'GET') !== 'GET')
      .map(([, init]) => (init!.method === 'DELETE' ? 'DELETE' : String(init!.body ?? '')));

  return { ...fake, control, students, writes, user: userEvent.setup() };
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const gradePath = (id: string, number = 1, attempt: Attempt = 'exam') =>
  `/students/${id}/grades/${number}/${attempt}`;
const location = () => screen.getByTestId('location').textContent;
const panel = (name: RegExp | string = /Acosta, Ana/) => screen.getByRole('dialog', { name });
const findPanel = (name: RegExp | string = /Acosta, Ana/) => screen.findByRole('dialog', { name });
const cell = (label: string) => screen.getByRole('combobox', { name: label });
const EXAM = 'Núcleo 1, evaluación';
const MAKEUP = 'Núcleo 1, recuperatorio 1';
const table = () => screen.getByRole('table', { name: 'Nota final de cada núcleo por alumno' });
const tableRow = (name: string) =>
  within(table()).getByRole('button', { name }).closest('tr')!;
const back = () => screen.getByRole('button', { name: 'atrás del navegador' });
const discardDialog = () => screen.queryByRole('dialog', { name: '¿Descartar los cambios?' });
const unload = () => {
  const event = new Event('beforeunload', { cancelable: true });
  window.dispatchEvent(event);
  return event.defaultPrevented;
};
const offline = () => failure(503, 'UNAVAILABLE', 'El servidor no responde.');

describe('lista de alumnos', () => {
  it('muestra la nota final de cada núcleo', async () => {
    setup();
    await screen.findByRole('button', { name: 'Acosta, Ana' });
    expect(within(tableRow('Acosta, Ana')).getAllByText('Aprobado, 8')).not.toHaveLength(0);
    expect(within(tableRow('Acosta, Ana')).getAllByText('Sin nota')).not.toHaveLength(0);
    expect(within(table()).getAllByRole('columnheader', { name: /^Núcleo/ })).toHaveLength(3);
  });

  it('sin alumnos invita a cargar el primero', async () => {
    const { user } = setup({ students: [] });
    expect(
      await screen.findByRole('heading', { name: 'Todavía no hay alumnos' }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Agregar alumno' }));
    expect(panel('Agregar alumno')).toBeInTheDocument();
  });

  it('si la lista falla lo dice y se puede reintentar', async () => {
    const { user, control } = setup();
    control.intercept = (path) => (path === `${COURSE_PATH}/students` ? offline() : undefined);
    expect(await screen.findByRole('alert')).toHaveTextContent('El servidor no responde.');
    control.intercept = () => undefined;
    await user.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(await screen.findByRole('button', { name: 'Acosta, Ana' })).toBeInTheDocument();
  });
});

describe('carga de alumnos', () => {
  async function openAdd(user: ReturnType<typeof userEvent.setup>) {
    await screen.findByRole('button', { name: 'Acosta, Ana' });
    await user.click(screen.getByRole('button', { name: 'Agregar alumno' }));
    return panel('Agregar alumno');
  }
  const field = (label: string) =>
    within(panel('Agregar alumno')).getByLabelText(label, { selector: 'input' });

  it('con Enter guarda, deja el formulario limpio y el foco en el nombre', async () => {
    const { user, writes } = setup();
    await openAdd(user);
    expect(field('Nombre')).toHaveFocus();
    await user.keyboard('Carla{Tab}Cabrera');
    await user.click(within(panel('Agregar alumno')).getByRole('button', { name: 'Agregar' }));
    expect(field('Nombre')).toHaveValue('');
    expect(field('Apellido')).toHaveValue('');
    expect(field('Nombre')).toHaveFocus();
    expect(await screen.findByText('Agregaste a Cabrera, Carla.')).toBeInTheDocument();
    expect(await within(table()).findByRole('button', { name: 'Cabrera, Carla' })).toBeVisible();
    expect(writes(`${COURSE_PATH}/students`)).toEqual([
      '{"firstName":"Carla","lastName":"Cabrera"}',
    ]);
  });

  it('un nombre repetido avisa pero deja agregarlo', async () => {
    const { user, students } = setup();
    await openAdd(user);
    await user.keyboard('ana{Tab}ACOSTA');
    expect(screen.getByText(/Ya hay un alumno con ese nombre/)).toBeInTheDocument();
    await user.click(within(panel('Agregar alumno')).getByRole('button', { name: 'Agregar' }));
    await waitFor(() => expect(students).toHaveLength(3));
    expect(screen.queryByText(/Ya hay un alumno con ese nombre/)).toBeNull();
  });

  it('si no se pudo agregar lo dice, conserva el nombre y deja reintentar', async () => {
    const { user, control, students } = setup();
    control.intercept = (path, init) =>
      init.method === 'POST' && path.endsWith('/students') ? offline() : undefined;
    await openAdd(user);
    await user.keyboard('Carla{Tab}Cabrera');
    await user.click(within(panel('Agregar alumno')).getByRole('button', { name: 'Agregar' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'No se pudo agregar a Cabrera, Carla. El servidor no responde.',
    );
    expect(screen.queryByText('Agregaste a Cabrera, Carla.')).toBeNull();
    expect(unload()).toBe(true);
    // Volver a escribirlo no es un repetido: nunca se guardó.
    await user.keyboard('Carla{Tab}Cabrera');
    expect(screen.queryByText(/Ya hay un alumno con ese nombre/)).toBeNull();
    await user.clear(field('Nombre'));
    await user.clear(field('Apellido'));
    control.intercept = () => undefined;
    await user.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(await screen.findByText('Agregaste a Cabrera, Carla.')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(students).toHaveLength(3);
  });

  it('valida antes de enviar y protege lo escrito al volver atrás', async () => {
    const { user, writes } = setup({ entries: ['/', COURSE_PATH] });
    await openAdd(user);
    await user.click(within(panel('Agregar alumno')).getByRole('button', { name: 'Agregar' }));
    expect(field('Nombre')).toHaveAccessibleDescription('Ingresá el nombre.');
    expect(field('Apellido')).toHaveAttribute('aria-invalid', 'true');
    expect(writes(`${COURSE_PATH}/students`)).toEqual([]);
    // El foco va al primer campo con error: así el lector de pantalla lo dice.
    expect(field('Nombre')).toHaveFocus();
    await user.type(field('Nombre'), 'Carla');
    await user.click(back());
    expect(discardDialog()).toBeInTheDocument();
    await user.click(within(discardDialog()!).getByRole('button', { name: 'Cancelar' }));
    expect(location()).toBe(COURSE_PATH);
    expect(field('Nombre')).toHaveValue('Carla');
  });
});

describe('panel del alumno', () => {
  it('se abre desde la lista y atrás lo cierra', async () => {
    const { user } = setup();
    await user.click(await screen.findByRole('button', { name: 'Acosta, Ana' }));
    expect(location()).toBe(studentPath(ANA));
    expect(panel()).toBeInTheDocument();
    expect(table()).toBeInTheDocument();
    await user.click(back());
    expect(location()).toBe(COURSE_PATH);
    expect(screen.queryByRole('dialog', { name: /Acosta/ })).toBeNull();
  });

  it('abre por la dirección, pasa de alumno y cierra sin volver por cada uno', async () => {
    const { user } = setup({ path: studentPath(ANA) });
    await findPanel();
    expect(cell(EXAM)).toHaveValue('8');
    expect(screen.getByRole('button', { name: 'Alumno anterior' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Alumno siguiente' }));
    expect(location()).toBe(studentPath(BRUNO));
    expect(cell(EXAM)).toHaveValue('');
    expect(screen.getByRole('button', { name: 'Alumno siguiente' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Cerrar' }));
    expect(location()).toBe(COURSE_PATH);
    expect(screen.getByRole('button', { name: 'Benítez, Bruno' })).toHaveFocus();
  });

  it('un alumno que no existe se dice', async () => {
    setup({ path: studentPath(uuid(99)) });
    expect(await screen.findByText(/No encontramos ese alumno/)).toBeInTheDocument();
  });

  it('el nombre se guarda con Guardar, y con cambios sin guardar pregunta antes de salir', async () => {
    const { user, writes } = setup({ entries: [COURSE_PATH, studentPath(ANA)] });
    await findPanel();
    const firstName = screen.getByLabelText('Nombre', { selector: 'input' });
    expect(screen.queryByRole('button', { name: 'Guardar' })).toBeNull();
    expect(unload()).toBe(false);
    await user.type(firstName, ' María');
    expect(unload()).toBe(true);

    await user.click(screen.getByRole('button', { name: 'Alumno siguiente' }));
    await user.click(within(discardDialog()!).getByRole('button', { name: 'Cancelar' }));
    await user.click(back());
    await user.click(within(discardDialog()!).getByRole('button', { name: 'Cancelar' }));
    await user.click(screen.getByRole('button', { name: 'Cerrar' }));
    await user.click(within(discardDialog()!).getByRole('button', { name: 'Cancelar' }));
    expect(location()).toBe(studentPath(ANA));
    expect(firstName).toHaveValue('Ana María');
    expect(writes(`/students/${ANA}`)).toEqual([]);

    await user.click(screen.getByRole('button', { name: 'Guardar' }));
    expect(await screen.findByRole('button', { name: 'Acosta, Ana María' })).toBeInTheDocument();
    expect(writes(`/students/${ANA}`)).toEqual(['{"firstName":"Ana María","lastName":"Acosta"}']);
    expect(unload()).toBe(false);
    await user.click(screen.getByRole('button', { name: 'Alumno siguiente' }));
    expect(discardDialog()).toBeNull();
    expect(location()).toBe(studentPath(BRUNO));
  });

  it('descartar deja ir sin guardar', async () => {
    const { user } = setup({ entries: [COURSE_PATH, studentPath(ANA)] });
    await findPanel();
    await user.type(screen.getByLabelText('Nombre', { selector: 'input' }), 'x');
    await user.click(back());
    await user.click(within(discardDialog()!).getByRole('button', { name: 'Descartar' }));
    await waitFor(() => expect(location()).toBe(COURSE_PATH));
    expect(screen.queryByRole('dialog', { name: /Acosta/ })).toBeNull();
  });
});

describe('carga de notas con el teclado', () => {
  async function open() {
    const app = setup({ path: studentPath(ANA), students: [row(ANA, 'Ana', 'Acosta')] });
    await findPanel();
    return app;
  }

  it('un número guarda la nota y la final sale de la respuesta', async () => {
    const { user, writes } = await open();
    await user.click(cell(EXAM));
    await user.keyboard('7');
    expect(cell(EXAM)).toHaveValue('7');
    await waitFor(() =>
      expect(within(tableRow('Acosta, Ana')).getAllByText('Aprobado, 7')).not.toHaveLength(0),
    );
    expect(within(panel()).getByText('Aprobado, 7')).toBeInTheDocument();
    expect(writes(gradePath(ANA))).toEqual(['{"score":7}']);
    expect(cell(EXAM)).toHaveFocus();
  });

  it('1 y 0 seguidos son un 10; un 0 solo no hace nada', async () => {
    const { user, writes } = await open();
    await user.click(cell(EXAM));
    await user.keyboard('0');
    expect(writes(gradePath(ANA))).toEqual([]);
    await user.keyboard('10');
    expect(cell(EXAM)).toHaveValue('10');
    await waitFor(() => expect(writes(gradePath(ANA)).at(-1)).toBe('{"score":10}'));
  });

  it('A marca ausente y Suprimir o Retroceso vacían el casillero', async () => {
    const { user, writes } = await open();
    await user.click(cell(EXAM));
    await user.keyboard('a');
    expect(cell(EXAM)).toHaveValue('absent');
    await waitFor(() => expect(writes(gradePath(ANA))).toEqual(['{"absent":true}']));
    await user.keyboard('{Delete}');
    expect(cell(EXAM)).toHaveValue('');
    await waitFor(() => expect(writes(gradePath(ANA)).at(-1)).toBe('DELETE'));
    await user.keyboard('5{Backspace}');
    expect(cell(EXAM)).toHaveValue('');
  });

  it.each([
    ['un número', 8, '7' as const, '{"score":7}'],
    ['A', 'absent' as const, 'a' as const, '{"absent":true}'],
  ])(
    'con la pantalla atrasada, escribir %s que ya se ve lo vuelve a guardar',
    async (_case, shown, key, sent) => {
      const value = shown === 'absent' ? shown : 7;
      const students = [row(ANA, 'Ana', 'Acosta', { '1/exam': value })];
      const { user, writes } = setup({ path: studentPath(ANA), students });
      await findPanel();
      // En otra pestaña o en el teléfono se cargó otra cosa: esta pantalla no se enteró.
      students[0]!.cells['1/exam'] = 5;
      await user.click(cell(EXAM));
      await user.keyboard(key);
      await waitFor(() => expect(writes(gradePath(ANA))).toEqual([sent]));
      await waitFor(() => expect(students[0]!.cells['1/exam']).toBe(value));
    },
  );

  it('un 1 escrito sobre un 1 que se ve también se guarda', async () => {
    const students = [row(ANA, 'Ana', 'Acosta', { '1/exam': 1 })];
    const { user, writes } = setup({ path: studentPath(ANA), students });
    await findPanel();
    students[0]!.cells['1/exam'] = 5;
    await user.click(cell(EXAM));
    await user.keyboard('1{Enter}');
    await waitFor(() => expect(students[0]!.cells['1/exam']).toBe(1));
    expect(writes(gradePath(ANA))).toEqual(['{"score":1}']);
  });

  it('repetir la nota mientras se está guardando no la manda dos veces', async () => {
    const { user, writes, control } = await open();
    const pending = deferred<Response>();
    control.intercept = (route) => (route === gradePath(ANA) ? pending.promise : undefined);
    await user.click(cell(EXAM));
    await user.keyboard('77');
    expect(writes(gradePath(ANA))).toEqual(['{"score":7}']);
    control.intercept = () => undefined;
    await act(async () => pending.resolve(offline()));
    expect(writes(gradePath(ANA))).toEqual(['{"score":7}']);
  });

  it('vaciar un casillero vacío no manda nada', async () => {
    const { user, writes } = await open();
    await user.click(cell(EXAM));
    await user.keyboard('{Delete}');
    expect(writes(gradePath(ANA))).toEqual([]);
  });

  it('Enter y las flechas mueven el foco; Tab sigue por la fila', async () => {
    const { user, writes } = await open();
    await user.click(cell(EXAM));
    await user.keyboard('{Enter}');
    expect(cell('Núcleo 2, evaluación')).toHaveFocus();
    await user.keyboard('{Shift>}{Enter}{/Shift}');
    expect(cell(EXAM)).toHaveFocus();
    await user.keyboard('{ArrowDown}{ArrowRight}');
    expect(cell('Núcleo 2, recuperatorio 1')).toHaveFocus();
    await user.keyboard('{ArrowUp}{ArrowLeft}');
    expect(cell(EXAM)).toHaveFocus();
    await user.tab();
    expect(cell(MAKEUP)).toHaveFocus();
    expect(writes(gradePath(ANA))).toEqual([]);
  });

  it('elegir en la lista también guarda', async () => {
    const { user, writes } = await open();
    await user.selectOptions(cell(EXAM), 'absent');
    await waitFor(() => expect(writes(gradePath(ANA))).toEqual(['{"absent":true}']));
  });

  it('después de aprobar, los recuperatorios siguen disponibles como opcionales', async () => {
    const { user } = await open();
    expect(cell(MAKEUP)).not.toHaveAccessibleDescription(/Opcional/);
    await user.click(cell(EXAM));
    await user.keyboard('8');
    await waitFor(() => expect(cell(MAKEUP)).toHaveAccessibleDescription(/Opcional/));
    expect(cell(MAKEUP)).toBeEnabled();
    expect(cell(EXAM)).not.toHaveAccessibleDescription(/Opcional/);
  });
});

describe('cargar la misma evaluación a todo el curso', () => {
  const RECUP = 'Núcleo 2, recuperatorio 1';
  async function open() {
    const app = setup({ path: studentPath(ANA) });
    await findPanel();
    return app;
  }

  it('Av Pág y Re Pág pasan de alumno en el mismo casillero, sin cambiar notas', async () => {
    const { user, calls } = await open();
    await user.click(cell(RECUP));
    await user.keyboard('{PageDown}');
    expect(location()).toBe(studentPath(BRUNO));
    expect(cell(RECUP)).toHaveFocus();
    expect(cell(RECUP)).toHaveValue('');
    // En el último no hay adónde ir: se queda como está.
    await user.keyboard('{PageDown}');
    expect(location()).toBe(studentPath(BRUNO));
    expect(cell(RECUP)).toHaveFocus();
    await user.keyboard('{PageUp}');
    expect(location()).toBe(studentPath(ANA));
    expect(cell(RECUP)).toHaveFocus();
    await user.keyboard('{PageUp}');
    expect(location()).toBe(studentPath(ANA));
    for (const id of [ANA, BRUNO]) expect(calls(gradePath(id, 2, 'makeup_1'))).toEqual([]);
  });

  it('con un nombre sin guardar, Av Pág pregunta antes de pasar de alumno', async () => {
    const { user } = await open();
    await user.type(screen.getByLabelText('Nombre', { selector: 'input' }), 'x');
    await user.click(cell(RECUP));
    await user.keyboard('{PageDown}');
    await user.click(within(discardDialog()!).getByRole('button', { name: 'Cancelar' }));
    expect(location()).toBe(studentPath(ANA));
  });

  it('Siguiente y Anterior dejan el foco en el mismo casillero', async () => {
    const { user } = await open();
    await user.click(cell(RECUP));
    await user.click(screen.getByRole('button', { name: 'Alumno siguiente' }));
    expect(location()).toBe(studentPath(BRUNO));
    expect(cell(RECUP)).toHaveFocus();
    await user.click(screen.getByRole('button', { name: 'Alumno anterior' }));
    expect(cell(RECUP)).toHaveFocus();
  });

  it('sin haber pasado por las notas, el foco no se pierde al llegar al último', async () => {
    const { user } = await open();
    await user.click(screen.getByRole('button', { name: 'Alumno siguiente' }));
    expect(panel(/Benítez/)).toHaveFocus();
  });

  it('dice a qué alumno se pasó y explica el atajo', async () => {
    const { user } = await open();
    const position = () => within(panel(/ de |,/)).getByText(/1 de 2|2 de 2/);
    expect(position()).toHaveTextContent('Acosta, Ana, 1 de 2');
    expect(position()).toHaveAttribute('aria-live', 'polite');
    expect(screen.getByText(/Av Pág y Re Pág/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Alumno siguiente' }));
    expect(position()).toHaveTextContent('Benítez, Bruno, 2 de 2');
  });

  it('Inicio y Fin no cambian ni borran la nota', async () => {
    const { user, writes } = await open();
    await user.click(cell(EXAM));
    for (const key of ['{Home}', '{End}']) {
      // `fireEvent` devuelve false si se frenó lo que haría el navegador con el <select>.
      expect(fireEvent.keyDown(cell(EXAM), { key: key.slice(1, -1) })).toBe(false);
      await user.keyboard(key);
    }
    expect(cell(EXAM)).toHaveValue('8');
    expect(writes(gradePath(ANA))).toEqual([]);
  });
});

describe('lista con muchos núcleos', () => {
  const sizes = (scrollWidth: number, clientWidth: number) => {
    Object.defineProperty(HTMLElement.prototype, 'scrollWidth', {
      configurable: true,
      get: () => scrollWidth,
    });
    Object.defineProperty(HTMLElement.prototype, 'clientWidth', {
      configurable: true,
      get: () => clientWidth,
    });
  };
  afterEach(() => {
    Reflect.deleteProperty(HTMLElement.prototype, 'scrollWidth');
    Reflect.deleteProperty(HTMLElement.prototype, 'clientWidth');
  });

  it('si no entran, lo dice y la tabla se puede desplazar con el teclado', async () => {
    sizes(1400, 800);
    setup();
    await screen.findByRole('button', { name: 'Acosta, Ana' });
    expect(screen.getByText(/Hay 3 núcleos: desplazá la tabla/)).toBeInTheDocument();
    const region = screen.getByRole('region', { name: /se desplaza de costado/ });
    expect(region).toHaveAttribute('tabindex', '0');
    expect(region).toContainElement(table());
  });

  it('si entran, no agrega nada', async () => {
    sizes(800, 800);
    setup();
    await screen.findByRole('button', { name: 'Acosta, Ana' });
    expect(screen.queryByText(/desplazá la tabla/)).toBeNull();
    expect(screen.queryByRole('region', { name: /se desplaza/ })).toBeNull();
  });
});

describe('un 1 que puede ser un 10', () => {
  const path = gradePath(ANA, 1, 'makeup_1');
  const WAIT = { timeout: 3000 };
  async function open() {
    const app = setup({ path: studentPath(ANA) });
    await findPanel();
    await app.user.click(cell(MAKEUP));
    return app;
  }
  /** Más que la espera del segundo dígito. */
  const later = () => act(() => new Promise((done) => setTimeout(done, 1300)));

  it('manda solo el 10; si falla y se descarta, no queda un 1', async () => {
    const { user, control, writes, students } = await open();
    control.intercept = (route) => (route === path ? offline() : undefined);
    await user.keyboard('10');
    const alert = await within(panel()).findByRole('alert');
    await later();
    expect(writes(path)).toEqual(['{"score":10}']);
    await user.click(within(alert).getByRole('button', { name: 'Descartar' }));
    expect(cell(MAKEUP)).toHaveValue('');
    expect(writes(path)).toEqual(['{"score":10}']);
    expect(students[0]!.cells['1/makeup_1']).toBeUndefined();
  });

  it('un 1 solo se guarda al rato; mientras tanto se ve sin guardar y protege la salida', async () => {
    const { user, writes } = await open();
    await user.keyboard('1');
    expect(cell(MAKEUP)).toHaveValue('1');
    expect(cell(MAKEUP)).toHaveAttribute('data-state', 'waiting');
    expect(within(panel()).getByText('Todavía sin guardar…')).toBeInTheDocument();
    expect(unload()).toBe(true);
    expect(writes(path)).toEqual([]);
    await waitFor(() => expect(cell(MAKEUP)).toHaveAttribute('data-state', 'saved'), WAIT);
    expect(writes(path)).toEqual(['{"score":1}']);
  });

  /** Escribe un 1 y deja pasar la espera: ya se guardó. */
  async function openWithSavedOne() {
    const app = await open();
    await app.user.keyboard('1');
    await waitFor(() => expect(cell(MAKEUP)).toHaveAttribute('data-state', 'saved'), WAIT);
    return app;
  }

  it('un 0 lento, con el foco todavía ahí, lo vuelve 10', async () => {
    const { user, writes, students } = await openWithSavedOne();
    await user.keyboard('0');
    expect(cell(MAKEUP)).toHaveValue('10');
    await waitFor(() => expect(students[0]!.cells['1/makeup_1']).toBe(10));
    expect(writes(path)).toEqual(['{"score":1}', '{"score":10}']);
  });

  it('si ese 10 no se guarda, el casillero muestra el fallo', async () => {
    const { user, control } = await openWithSavedOne();
    control.intercept = (route) => (route === path ? offline() : undefined);
    await user.keyboard('0');
    const alert = await within(panel()).findByRole('alert');
    expect(cell(MAKEUP)).toHaveValue('10');
    expect(cell(MAKEUP)).toHaveAttribute('data-state', 'failed');
    await user.click(within(alert).getByRole('button', { name: 'Descartar' }));
    // El 1 sí se había guardado.
    expect(cell(MAKEUP)).toHaveValue('1');
  });

  it('un 0 sobre un 1 que ya estaba no hace nada', async () => {
    const students = [row(ANA, 'Ana', 'Acosta', { '1/makeup_1': 1 })];
    const { user, writes } = setup({ path: studentPath(ANA), students });
    await findPanel();
    await user.click(cell(MAKEUP));
    await user.keyboard('0');
    expect(cell(MAKEUP)).toHaveValue('1');
    expect(writes(path)).toEqual([]);
  });

  it.each([
    [
      'si salió del casillero y volvió',
      async () => {
        act(() => cell(MAKEUP).blur());
        act(() => cell(MAKEUP).focus());
      },
    ],
    ['después de otra tecla', (user: User) => user.keyboard('{ArrowUp}')],
  ])('un 0 no convierte el 1 guardado %s', async (_name, between) => {
    const { user, writes } = await openWithSavedOne();
    await between(user);
    expect(cell(MAKEUP)).toHaveFocus();
    await user.keyboard('0');
    expect(cell(MAKEUP)).toHaveValue('1');
    expect(writes(path)).toEqual(['{"score":1}']);
  });

  it('un 0 sobre otro valor no hace nada', async () => {
    const { user, writes } = await openWithSavedOne();
    await user.selectOptions(cell(MAKEUP), '5');
    await user.keyboard('0');
    expect(cell(MAKEUP)).toHaveValue('5');
    await user.keyboard('70');
    expect(cell(MAKEUP)).toHaveValue('7');
    await waitFor(() =>
      expect(writes(path)).toEqual(['{"score":1}', '{"score":5}', '{"score":7}']),
    );
  });

  it.each([
    ['Enter', (user: User) => user.keyboard('{Enter}')],
    ['Tab', (user: User) => user.tab()],
    ['una flecha', (user: User) => user.keyboard('{ArrowRight}')],
    ['una flecha contra el borde', (user: User) => user.keyboard('{ArrowUp}')],
    ['salir del casillero', () => act(async () => cell(MAKEUP).blur())],
    ['Av Pág', (user: User) => user.keyboard('{PageDown}')],
    // Sin mover el foco: lo guarda el casillero al desmontarse.
    ['pasar de alumno', () => act(async () => void fireEvent.click(screen.getByRole('button', { name: 'Alumno siguiente' })))],
    ['cerrar el panel', () => act(async () => void fireEvent.click(screen.getByRole('button', { name: 'Cerrar' })))],
    ['Esc', (user: User) => user.keyboard('{Escape}')],
  ])('%s guarda enseguida el 1 que esperaba', async (_name, trigger) => {
    const { user, writes } = await open();
    await user.keyboard('1');
    await trigger(user);
    expect(writes(path)).toEqual(['{"score":1}']);
    await later();
    expect(writes(path)).toEqual(['{"score":1}']);
  });

  it.each([
    ['otro número', '7', ['{"score":7}'], '7'],
    ['A', 'a', ['{"absent":true}'], 'absent'],
    ['Suprimir', '{Delete}', [], ''],
  ])('después del 1, %s vale como siempre', async (_name, keys, sent, value) => {
    const { user, writes } = await open();
    await user.keyboard(`1${keys}`);
    await later();
    expect(cell(MAKEUP)).toHaveValue(value);
    expect(writes(path)).toEqual(sent);
  });

  it('con un guardado del mismo casillero en camino, el 1 sale después', async () => {
    const { user, control, writes } = await open();
    const first = deferred<Response>();
    control.intercept = (route) => (route === path ? first.promise : undefined);
    await user.keyboard('51{Enter}');
    control.intercept = () => undefined;
    await act(async () => first.resolve(offline()));
    await waitFor(() => expect(writes(path)).toEqual(['{"score":5}', '{"score":1}']));
  });
});

describe('volver a la pestaña', () => {
  it('relee las notas sin pisar lo que falta guardar', async () => {
    const { user, control, students } = setup({ path: studentPath(ANA) });
    await findPanel();
    const path = gradePath(ANA, 1, 'makeup_1');
    control.intercept = (route) => (route === path ? offline() : undefined);
    await user.click(cell(MAKEUP));
    await user.keyboard('9');
    await within(panel()).findByRole('alert');
    // Lo que se cargó desde otra ventana.
    Object.assign(students[0]!.cells, { '1/exam': 5, '1/makeup_1': 3, '2/exam': 4 });
    act(() => void window.dispatchEvent(new Event('focus')));
    await waitFor(() => expect(cell(EXAM)).toHaveValue('5'));
    expect(cell('Núcleo 2, evaluación')).toHaveValue('4');
    expect(cell(MAKEUP)).toHaveValue('9');
    expect(cell(MAKEUP)).toHaveAttribute('data-state', 'failed');
  });
});

describe('sesión vencida con observaciones a medio escribir', () => {
  const NOTE = 'Borrador privado';
  async function endingWith(write: (box: HTMLElement) => void) {
    const app = setup({ path: studentPath(ANA) });
    const box = await within(
      await screen.findByRole('region', { name: 'Observaciones' }),
    ).findByRole('textbox');
    write(box);
    // Volver a la ventana relee, y la sesión ya no está.
    app.control.intercept = () => failure(401, 'UNAUTHORIZED', 'x');
    app.handlers['/auth/refresh'] = noSession;
    act(() => void window.dispatchEvent(new Event('focus')));
    await screen.findByRole('heading', { name: 'Entrá a tu cuenta' });
    return screen.getByRole('status');
  }

  it('el ingreso dice que quedó algo sin guardar, sin guardar el texto en ningún lado', async () => {
    const status = await endingWith((box) => fireEvent.change(box, { target: { value: NOTE } }));
    expect(status).toHaveTextContent(
      'Tu sesión venció. Quedó algo sin guardar: cuando entres, revisalo y volvé a cargarlo.',
    );
    expect({ ...localStorage, ...sessionStorage }).toEqual({ 'gestora.theme': 'light' });
    expect(document.body).not.toHaveTextContent(NOTE);
  });

  it('un borrador deshecho no cuenta', async () => {
    const status = await endingWith((box) => {
      const saved = (box as HTMLTextAreaElement).value;
      fireEvent.change(box, { target: { value: NOTE } });
      fireEvent.change(box, { target: { value: saved } });
    });
    expect(status).toHaveTextContent('Tu sesión venció. Entrá de nuevo para seguir.');
  });
});

describe('sesión vencida cargando notas', () => {
  it('el ingreso dice que venció y que quedó algo sin guardar, sin dejar datos en el navegador', async () => {
    const { user, control, handlers } = setup({ path: studentPath(ANA) });
    await findPanel();
    control.intercept = (route) =>
      route.includes('/grades/') ? failure(401, 'UNAUTHORIZED', 'x') : undefined;
    handlers['/auth/refresh'] = noSession;
    handlers['/auth/login'] = () => session();
    await user.click(cell(MAKEUP));
    await user.keyboard('9');
    expect(
      await screen.findByRole('heading', { name: 'Entrá a tu cuenta' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(
      'Tu sesión venció. Quedó algo sin guardar: cuando entres, revisalo y volvé a cargarlo.',
    );
    expect({ ...localStorage, ...sessionStorage }).toEqual({ 'gestora.theme': 'light' });
    control.intercept = () => undefined;
    await user.type(screen.getByLabelText('Email'), 'ana@example.com');
    await user.type(screen.getByLabelText('Contraseña'), 'secreta-123{Enter}');
    expect(await findPanel()).toBeInTheDocument();
    expect(location()).toBe(studentPath(ANA));
  });
});

/**
 * Teclas sin pintar entre una y otra, cada una al que tiene el foco en ese momento: lo que pasa
 * cuando se escribe más rápido de lo que la pantalla se actualiza.
 */
const burst = (...keys: string[]) =>
  act(async () => {
    for (const key of keys) fireEvent.keyDown(document.activeElement!, { key });
  });

describe('teclas más rápidas que la pantalla', () => {
  const MAKEUP_PATH = gradePath(ANA, 1, 'makeup_1');
  async function open(students?: Row[]) {
    const app = setup({ path: studentPath(students?.[0]?.id ?? ANA), students });
    await screen.findByRole('dialog');
    await screen.findByRole('combobox', { name: EXAM });
    return app;
  }

  it('el 0 pegado al 1 es un 10, sin guardar el 1', async () => {
    const { user, writes } = await open();
    await user.click(cell(MAKEUP));
    await burst('1', '0');
    expect(cell(MAKEUP)).toHaveValue('10');
    await act(() => new Promise((done) => setTimeout(done, 1300)));
    expect(writes(MAKEUP_PATH)).toEqual(['{"score":10}']);
  });

  it.each([
    ['A después de 1', ['1', 'a'], ['{"absent":true}'], 'absent'],
    ['Suprimir después de 1', ['1', 'Delete'], [], ''],
    ['Suprimir después de un número', ['7', 'Delete'], ['{"score":7}', 'DELETE'], ''],
    ['un número después de otro', ['5', '7'], ['{"score":5}', '{"score":7}'], '7'],
  ])('%s, pegados, vale el último', async (_name, keys, sent, value) => {
    const { user, writes } = await open();
    await user.click(cell(MAKEUP));
    await burst(...keys);
    expect(cell(MAKEUP)).toHaveValue(value);
    await waitFor(() => expect(writes(MAKEUP_PATH)).toEqual(sent));
  });

  it('Enter pegado a la nota siguiente la pone en el núcleo de abajo', async () => {
    const { user, students } = await open();
    await user.click(cell(EXAM));
    await burst('9', 'Enter', '1', '0', 'Enter', 'a');
    await waitFor(() =>
      expect(students[0]!.cells).toEqual({ '1/exam': 9, '2/exam': 10, '3/exam': 'absent' }),
    );
  });

  it('lo que se escribe después de Av Pág va al alumno nuevo, y nada se pierde', async () => {
    const many = Array.from({ length: 28 }, (_, i) =>
      row(uuid(i + 1), 'Inventado', `Apellido ${String(i + 1).padStart(2, '0')}`),
    );
    const { user, students } = await open(many);
    await user.click(cell(EXAM));
    const values = [10, 7, 1, 'absent'] as const;
    const keys = [['1', '0'], ['7'], ['1'], ['a']];
    await burst(...many.flatMap((_, i) => [...keys[i % 4]!, ...(i < 27 ? ['PageDown'] : [])]));
    expect(location()).toBe(studentPath(uuid(28)));
    expect(cell(EXAM)).toHaveFocus();
    await waitFor(
      () =>
        expect(students.map((student) => student.cells)).toEqual(
          many.map((_, i) => ({ '1/exam': values[i % 4] })),
        ),
      { timeout: 3000 },
    );
  });

  it('con Av Pág repetido avanza de a uno, y en el último se queda', async () => {
    const many = ['Uno', 'Dos', 'Tres'].map((name, i) => row(uuid(i + 1), name, `Apellido ${i}`));
    const { user, students } = await open(many);
    await user.click(cell(EXAM));
    await burst('PageDown', 'PageDown', 'PageDown', 'PageDown', '6', 'PageUp', '4');
    await waitFor(() =>
      expect(students.map((student) => student.cells)).toEqual([
        {},
        { '1/exam': 4 },
        { '1/exam': 6 },
      ]),
    );
  });

  it('con el botón Siguiente, la tecla pegada al clic ya es del alumno nuevo', async () => {
    const { user, students } = await open();
    await user.click(cell(EXAM));
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Alumno siguiente' }));
      fireEvent.keyDown(document.activeElement!, { key: '5' });
    });
    await waitFor(() => expect(students[1]!.cells).toEqual({ '1/exam': 5 }));
    expect(students[0]!.cells).toEqual({ '1/exam': 8 });
  });

  it('si pregunta por el nombre sin guardar, lo que se sigue escribiendo no va a nadie', async () => {
    const { user, students, calls } = await open();
    await user.type(screen.getByLabelText('Nombre', { selector: 'input' }), 'x');
    await user.click(cell(MAKEUP));
    await burst('PageDown', '7', '1', '0', 'a', 'Delete');
    expect(discardDialog()).toBeInTheDocument();
    expect(calls(MAKEUP_PATH)).toEqual([]);
    await user.click(within(discardDialog()!).getByRole('button', { name: 'Descartar' }));
    expect(location()).toBe(studentPath(BRUNO));
    expect(cell(MAKEUP)).toHaveFocus();
    expect(students.map((student) => student.cells)).toEqual([{ '1/exam': 8 }, {}]);
  });
});

describe('cerrar la sesión desde otra pestaña', () => {
  const path = gradePath(ANA, 1, 'makeup_1');
  const later = () => act(() => new Promise((done) => setTimeout(done, 1300)));
  async function logoutElsewhere() {
    const other = new BroadcastChannel(SESSION_CHANNEL);
    other.postMessage('logout');
    await screen.findByRole('heading', { name: 'Entrá a tu cuenta' });
    other.close();
  }
  const NOTICE =
    'Cerraste la sesión en otra pestaña. Quedó algo sin guardar: cuando entres, revisalo y volvé a cargarlo.';

  async function open() {
    const app = setup({ path: studentPath(ANA) });
    await findPanel();
    await app.user.click(cell(MAKEUP));
    return app;
  }

  it('con un 1 esperando lo dice y no manda nada sin sesión', async () => {
    const { user, writes } = await open();
    await user.keyboard('1');
    await logoutElsewhere();
    expect(screen.getByRole('status')).toHaveTextContent(NOTICE);
    await later();
    expect(writes(path)).toEqual([]);
  });

  it('con un guardado en camino lo dice y no manda el que venía atrás', async () => {
    const { user, control, writes } = await open();
    const first = deferred<Response>();
    control.intercept = (route) => (route === path ? first.promise : undefined);
    await user.keyboard('56');
    await logoutElsewhere();
    expect(screen.getByRole('status')).toHaveTextContent(NOTICE);
    await act(async () => first.resolve(offline()));
    await later();
    expect(writes(path)).toEqual(['{"score":5}']);
  });

  it('con un guardado fallido lo dice', async () => {
    const { user, control, writes } = await open();
    control.intercept = (route) => (route === path ? offline() : undefined);
    await user.keyboard('9');
    await within(panel()).findByRole('alert');
    await logoutElsewhere();
    expect(screen.getByRole('status')).toHaveTextContent(NOTICE);
    expect(writes(path)).toHaveLength(1);
  });

  it('sin nada pendiente no dice nada', async () => {
    await open();
    await logoutElsewhere();
    expect(screen.queryByRole('status')).toBeNull();
  });
});

describe('estados del guardado', () => {
  async function open() {
    const app = setup({ path: studentPath(ANA) });
    await findPanel();
    await app.user.click(cell(MAKEUP));
    return app;
  }
  const path = gradePath(ANA, 1, 'makeup_1');

  it('muestra guardando y después guardado', async () => {
    const { user, control } = await open();
    const pending = deferred<Response>();
    control.intercept = (route) => (route === path ? pending.promise : undefined);
    await user.keyboard('9');
    expect(within(panel()).getByText('Guardando…')).toBeInTheDocument();
    expect(cell(MAKEUP)).toHaveAttribute('data-state', 'saving');
    expect(unload()).toBe(true);
    control.intercept = () => undefined;
    await act(async () =>
      pending.resolve(
        json(200, {
          data: { nucleus: nucleus(row(ANA, '', '', { '1/exam': 8, '1/makeup_1': 9 }), 1) },
        }),
      ),
    );
    await waitFor(() => expect(cell(MAKEUP)).toHaveAttribute('data-state', 'saved'));
    expect(within(panel()).queryByText('Guardando…')).toBeNull();
    expect(unload()).toBe(false);
  });

  it('cambios seguidos en un casillero van de a uno y queda el último', async () => {
    const { user, control, writes, students } = await open();
    const first = deferred<Response>();
    control.intercept = (route) => (route === path ? first.promise : undefined);
    await user.keyboard('5');
    await user.keyboard('6');
    await user.keyboard('9');
    expect(writes(path)).toEqual(['{"score":5}']);
    control.intercept = () => undefined;
    await act(async () =>
      first.resolve(
        json(200, {
          data: { nucleus: nucleus(row(ANA, '', '', { '1/exam': 8, '1/makeup_1': 5 }), 1) },
        }),
      ),
    );
    await waitFor(() => expect(cell(MAKEUP)).toHaveAttribute('data-state', 'saved'));
    expect(writes(path)).toEqual(['{"score":5}', '{"score":9}']);
    expect(cell(MAKEUP)).toHaveValue('9');
    expect(students[0]!.cells['1/makeup_1']).toBe(9);
    expect(within(panel()).getByText('Aprobado, 9')).toBeInTheDocument();
  });

  it('un fallo no parece guardado, y se puede reintentar', async () => {
    const { user, control, students } = await open();
    control.intercept = (route) => (route === path ? offline() : undefined);
    await user.keyboard('9');
    const alert = await within(panel()).findByRole('alert');
    expect(alert).toHaveTextContent(
      'No se guardó el recuperatorio 1 del núcleo 1. El servidor no responde.',
    );
    expect(cell(MAKEUP)).toHaveValue('9');
    expect(cell(MAKEUP)).toHaveAttribute('data-state', 'failed');
    expect(cell(MAKEUP)).toHaveAttribute('aria-invalid', 'true');
    // La final sigue siendo la del server.
    expect(within(panel()).getByText('Aprobado, 8')).toBeInTheDocument();
    expect(within(panel()).getByText('Hay 1 nota sin guardar.')).toBeInTheDocument();
    expect(tableRow('Acosta, Ana')).toHaveTextContent('Sin guardar');
    expect(unload()).toBe(true);
    control.intercept = () => undefined;
    await user.click(within(alert).getByRole('button', { name: 'Reintentar' }));
    await waitFor(() => expect(cell(MAKEUP)).toHaveAttribute('data-state', 'saved'));
    expect(within(panel()).queryByRole('alert')).toBeNull();
    expect(students[0]!.cells['1/makeup_1']).toBe(9);
    expect(within(panel()).getByText('Aprobado, 9')).toBeInTheDocument();
    expect(tableRow('Acosta, Ana')).not.toHaveTextContent('Sin guardar');
  });

  it('el aviso de un fallo queda a la vista', async () => {
    const scrollIntoView = vi.fn();
    HTMLElement.prototype.scrollIntoView = scrollIntoView;
    try {
      const { user, control } = setup({ path: studentPath(ANA) });
      await findPanel();
      control.intercept = (path) => (path.includes('/grades/') ? offline() : undefined);
      scrollIntoView.mockClear();
      await user.click(cell(MAKEUP));
      await user.keyboard('9');
      const alert = await screen.findByRole('alert');
      // Comparado a mano: si falla, imprimir los nodos del DOM no termina nunca.
      expect(scrollIntoView.mock.contexts.some((node) => node === alert)).toBe(true);
    } finally {
      Reflect.deleteProperty(HTMLElement.prototype, 'scrollIntoView');
    }
  });

  it('descartar vuelve a lo guardado', async () => {
    const { user, control } = await open();
    control.intercept = (route) => (route === path ? offline() : undefined);
    await user.keyboard('9');
    const alert = await within(panel()).findByRole('alert');
    await user.click(within(alert).getByRole('button', { name: 'Descartar' }));
    expect(cell(MAKEUP)).toHaveValue('');
    expect(within(panel()).queryByRole('alert')).toBeNull();
    expect(unload()).toBe(false);
  });

  it('lo pendiente y lo fallido no se pierde al pasar de alumno o cerrar', async () => {
    const { user, control, students } = await open();
    const pending = deferred<Response>();
    control.intercept = (route) => (route === path ? pending.promise : undefined);
    await user.keyboard('9');
    await user.click(screen.getByRole('button', { name: 'Alumno siguiente' }));
    expect(cell(MAKEUP)).toHaveValue('');
    await user.click(screen.getByRole('button', { name: 'Alumno anterior' }));
    expect(cell(MAKEUP)).toHaveValue('9');
    expect(cell(MAKEUP)).toHaveAttribute('data-state', 'saving');
    await user.click(screen.getByRole('button', { name: 'Cerrar' }));
    await act(async () => pending.resolve(offline()));

    const banner = await screen.findByRole('alert');
    expect(banner).toHaveTextContent('Hay 1 nota sin guardar: Acosta, Ana.');
    expect(tableRow('Acosta, Ana')).toHaveTextContent('Sin guardar');
    await user.click(screen.getByRole('link', { name: 'Tus cursos' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Hay 1 nota sin guardar');
    control.intercept = () => undefined;
    await user.click(screen.getByRole('button', { name: 'Reintentar' }));
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
    expect(students[0]!.cells['1/makeup_1']).toBe(9);
  });

  it('cerrar la sesión con una nota sin guardar pregunta antes', async () => {
    const { user, control, calls } = await open();
    control.intercept = (route) => (route === path ? offline() : undefined);
    await user.keyboard('9');
    await within(panel()).findByRole('alert');
    await user.click(screen.getByRole('button', { name: /Ana Inventada/ }));
    await user.click(screen.getByRole('button', { name: 'Cerrar sesión' }));
    expect(discardDialog()).toBeInTheDocument();
    expect(calls('/auth/logout')).toHaveLength(0);
    await user.click(within(discardDialog()!).getByRole('button', { name: 'Descartar' }));
    await waitFor(() => expect(location()).toBe('/login'));
  });
});

describe('errores del nombre', () => {
  it('al guardar un nombre incompleto, el foco va al campo con error', async () => {
    const { user, writes } = setup({ path: studentPath(ANA) });
    await findPanel();
    await user.clear(within(panel()).getByLabelText('Apellido'));
    await user.click(within(panel()).getByRole('button', { name: 'Guardar' }));
    expect(within(panel()).getByLabelText('Apellido')).toHaveFocus();
    expect(writes(`/students/${ANA}`)).toEqual([]);
  });
});

describe('archivo', () => {
  it('archiva con confirmación y se puede restaurar', async () => {
    const { user, students } = setup({ path: studentPath(ANA) });
    await findPanel();
    await user.click(within(panel()).getByRole('button', { name: 'Archivar alumno' }));
    const confirm = screen.getByRole('dialog', { name: '¿Archivar a Acosta, Ana?' });
    expect(confirm).toHaveTextContent('No se pierde nada');
    await user.click(within(confirm).getByRole('button', { name: 'Archivar' }));
    expect(await screen.findByText(/Se archivó a Acosta, Ana/)).toBeInTheDocument();
    expect(location()).toBe(COURSE_PATH);
    await waitFor(() =>
      expect(within(table()).queryByRole('button', { name: 'Acosta, Ana' })).toBeNull(),
    );
    await waitFor(() => expect(screen.getByRole('main')).toHaveFocus());
    expect(students[0]!.cells['1/exam']).toBe(8);

    await user.click(await screen.findByRole('button', { name: 'Alumnos archivados (1)' }));
    await user.click(screen.getByRole('button', { name: 'Restaurar a Acosta, Ana' }));
    expect(await within(table()).findByRole('button', { name: 'Acosta, Ana' })).toBeVisible();
    expect(screen.queryByRole('button', { name: /Alumnos archivados/ })).toBeNull();
  });

  it('un alumno archivado se ve pero no se modifica', async () => {
    const archived = { ...row(ANA, 'Ana', 'Acosta', { '1/exam': 8 }), archived: true };
    const { user } = setup({ students: [archived], path: studentPath(ANA) });
    await findPanel();
    expect(within(panel()).getByText(/Este alumno está archivado/)).toBeInTheDocument();
    expect(within(panel()).queryByRole('combobox')).toBeNull();
    expect(within(panel()).queryByRole('textbox')).toBeNull();
    await user.click(within(panel()).getByRole('button', { name: 'Restaurar' }));
    expect(await within(panel()).findByRole('combobox', { name: EXAM })).toHaveValue('8');
  });

  it('en un curso archivado todo es de solo lectura y dice por qué', async () => {
    setup({
      courseChanges: { archivedAt: '2027-03-01T10:00:00.000Z' },
      path: studentPath(ANA),
    });
    await findPanel();
    expect(within(panel()).getByText(/El curso está archivado/)).toBeInTheDocument();
    expect(within(panel()).getByRole('button', { name: 'Restaurar curso' })).toBeInTheDocument();
    expect(within(panel()).queryByRole('combobox')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Agregar alumno' })).toBeNull();
  });
});

describe('avisos', () => {
  it('el de éxito se va solo sin mover el foco', async () => {
    setup({ path: studentPath(ANA) });
    await findPanel();
    fireEvent.change(screen.getByLabelText('Nombre', { selector: 'input' }), {
      target: { value: 'Analía' },
    });
    vi.useFakeTimers({ shouldAdvanceTime: true });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));
    expect(await screen.findByText('Cambios guardados.')).toBeInTheDocument();
    const focused = document.activeElement;
    await act(() => vi.advanceTimersByTimeAsync(6_500));
    expect(screen.queryByText('Cambios guardados.')).toBeNull();
    expect(document.activeElement).toBe(focused);
  });
});

describe('observaciones', () => {
  const NOTE = 'Participa en clase.\n\n\tEntregar el trabajo práctico.';
  const ana = (changes: Partial<Row> = {}) => ({
    ...row(ANA, 'Ana', 'Acosta', { '1/exam': 8 }),
    observations: NOTE,
    ...changes,
  });
  const bruno = () => ({ ...row(BRUNO, 'Bruno', 'Benítez'), observations: 'Trae la carpeta.' });
  const section = () => within(panel(/Acosta|Benítez/)).getByRole('region', { name: 'Observaciones' });
  const box = () => within(section()).getByRole('textbox', { name: 'Observaciones' });
  const findBox = async () =>
    within(await screen.findByRole('region', { name: 'Observaciones' })).findByRole('textbox');
  const save = () => within(section()).queryByRole('button', { name: 'Guardar' });
  const type = (value: string) => fireEvent.change(box(), { target: { value } });
  const next = () => screen.getByRole('button', { name: 'Alumno siguiente' });
  const previous = () => screen.getByRole('button', { name: 'Alumno anterior' });

  async function open(changes: Partial<Row> = {}) {
    const app = setup({ students: [ana(changes), bruno()], entries: [COURSE_PATH, studentPath(ANA)] });
    await findBox();
    return app;
  }

  it('se piden al abrir al alumno, no con la lista, y van debajo de las notas', async () => {
    const { user, calls } = setup({ students: [ana(), bruno()] });
    await screen.findByRole('button', { name: 'Acosta, Ana' });
    expect(calls(`/students/${ANA}`)).toHaveLength(0);
    expect(screen.queryByText(/Participa en clase/)).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Acosta, Ana' }));
    expect(await findBox()).toHaveValue(NOTE);
    expect(calls(`/students/${ANA}`)).toHaveLength(1);
    const grades = within(panel()).getByRole('table', { name: 'Notas por núcleo' });
    expect(grades.compareDocumentPosition(box())).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(save()).toBeNull();
  });

  it('se editan y se borran con Guardar', async () => {
    const { user, writes, students } = await open();
    type('Otra cosa.\nSegundo renglón.');
    expect(unload()).toBe(true);
    await user.click(save()!);
    expect(await screen.findByText('Cambios guardados.')).toBeInTheDocument();
    expect(save()).toBeNull();
    expect(box()).toHaveValue('Otra cosa.\nSegundo renglón.');
    expect(unload()).toBe(false);

    await user.clear(box());
    await user.click(save()!);
    await waitFor(() => expect(students[0]!.observations).toBe(''));
    expect(box()).toHaveValue('');
    expect(writes(`/students/${ANA}`)).toEqual([
      '{"observations":"Otra cosa.\\nSegundo renglón."}',
      '{"observations":""}',
    ]);
  });

  it('Cancelar vuelve a lo guardado sin mandar nada', async () => {
    const { user, writes } = await open();
    type('Borrador');
    await user.click(within(section()).getByRole('button', { name: 'Cancelar' }));
    expect(box()).toHaveValue(NOTE);
    expect(save()).toBeNull();
    expect(writes(`/students/${ANA}`)).toEqual([]);
  });

  it('las teclas de las notas, adentro, solo escriben', async () => {
    const { user, fetch } = await open({ observations: '' });
    await user.click(box());
    await user.keyboard('a10{PageDown}{PageUp}{Delete}{Enter}A7');
    expect(box()).toHaveValue('a10\nA7');
    expect(location()).toBe(studentPath(ANA));
    expect(cell(EXAM)).toHaveValue('8');
    expect(discardDialog()).toBeNull();
    expect(fetch.mock.calls.filter(([, init]) => init?.method && init.method !== 'GET').map(([url]) => url))
      .not.toContainEqual(expect.stringContaining('/students/'));
  });

  it('sin guardar, pregunta antes de cambiar de alumno o cerrar; descartar no mezcla textos', async () => {
    const { user, writes } = await open();
    type('Borrador de Ana');
    const leaving = [
      next,
      () => tableRow('Benítez, Bruno').querySelector('button')!,
      back,
      () => screen.getByRole('button', { name: 'Cerrar' }),
    ];
    for (const control of leaving) {
      await user.click(control());
      await user.click(within(discardDialog()!).getByRole('button', { name: 'Cancelar' }));
      expect(location()).toBe(studentPath(ANA));
      expect(box()).toHaveValue('Borrador de Ana');
    }
    await user.click(next());
    await user.click(within(discardDialog()!).getByRole('button', { name: 'Descartar' }));
    await waitFor(() => expect(location()).toBe(studentPath(BRUNO)));
    expect(await findBox()).toHaveValue('Trae la carpeta.');
    await user.click(previous());
    expect(await findBox()).toHaveValue(NOTE);
    expect(writes(`/students/${ANA}`)).toEqual([]);
    expect(writes(`/students/${BRUNO}`)).toEqual([]);
  });

  it('una lectura lenta no deja escribir a ciegas ni cae en otro alumno', async () => {
    const app = setup({ students: [ana(), bruno()], path: studentPath(ANA) });
    const slow = deferred<Response>();
    app.control.intercept = (route) => (route === `/students/${ANA}` ? slow.promise : undefined);
    await findPanel();
    expect(within(panel()).getByText('Cargando las observaciones…')).toBeInTheDocument();
    expect(within(panel()).queryByRole('textbox', { name: 'Observaciones' })).toBeNull();
    await app.user.click(next());
    expect(await findBox()).toHaveValue('Trae la carpeta.');
    type('Borrador de Bruno');
    await act(async () => slow.resolve(one(ana())));
    expect(box()).toHaveValue('Borrador de Bruno');
  });

  it('si no se pueden leer, lo dice y deja reintentar', async () => {
    const app = setup({ students: [ana(), bruno()], path: studentPath(ANA) });
    app.control.intercept = (route) => (route === `/students/${ANA}` ? offline() : undefined);
    await findPanel();
    expect(await within(section()).findByRole('alert')).toHaveTextContent('El servidor no responde.');
    expect(within(section()).queryByRole('textbox')).toBeNull();
    app.control.intercept = () => undefined;
    await app.user.click(within(section()).getByRole('button', { name: 'Reintentar' }));
    expect(await findBox()).toHaveValue(NOTE);
  });

  it('un guardado lento no pisa lo que se sigue escribiendo', async () => {
    const { user, control, students } = await open();
    const slow = deferred<Response>();
    control.intercept = (route, init) =>
      route === `/students/${ANA}` && init.method === 'PATCH' ? slow.promise : undefined;
    type('Primera versión');
    await user.click(save()!);
    type('Primera versión, y sigo');
    control.intercept = () => undefined;
    students[0]!.observations = 'Primera versión';
    await act(async () => slow.resolve(one(students[0]!)));
    expect(await screen.findByText('Cambios guardados.')).toBeInTheDocument();
    expect(box()).toHaveValue('Primera versión, y sigo');
    expect(save()).toBeInTheDocument();
    expect(unload()).toBe(true);
  });

  it('si se guardó pero no se puede releer, queda lo guardado a la vista', async () => {
    const { user, control } = await open();
    control.intercept = (_route, init) => (init.method === 'PATCH' ? undefined : offline());
    type('Guardado sin releer');
    await user.click(save()!);
    expect(await screen.findByText('Cambios guardados.')).toBeInTheDocument();
    expect(box()).toHaveValue('Guardado sin releer');
    expect(save()).toBeNull();
  });

  it('volver a la ventana no pisa un borrador', async () => {
    const { calls, students } = await open();
    type('Borrador');
    students[0]!.observations = 'Escrito en el teléfono';
    const reads = calls(`/students/${ANA}`).length;
    await act(async () => void window.dispatchEvent(new Event('focus')));
    await waitFor(() => expect(calls(`/students/${ANA}`).length).toBeGreaterThan(reads));
    expect(box()).toHaveValue('Borrador');
  });

  it('escrito de vuelta como estaba deja de ser un borrador: no tapa lo que llegue después', async () => {
    const { calls, writes, students } = await open();
    type('Borrador');
    type(NOTE);
    expect(save()).toBeNull();
    expect(unload()).toBe(false);
    students[0]!.observations = 'Escrito en el teléfono';
    const reads = calls(`/students/${ANA}`).length;
    await act(async () => void window.dispatchEvent(new Event('focus')));
    await waitFor(() => expect(calls(`/students/${ANA}`).length).toBeGreaterThan(reads));
    await waitFor(() => expect(box()).toHaveValue('Escrito en el teléfono'));
    expect(save()).toBeNull();
    expect(writes(`/students/${ANA}`)).toEqual([]);
  });

  it('volver a lo anterior mientras se guarda sigue siendo un cambio', async () => {
    const { user, control, students } = await open();
    const slow = deferred<Response>();
    control.intercept = (route, init) =>
      route === `/students/${ANA}` && init.method === 'PATCH' ? slow.promise : undefined;
    type('Versión nueva');
    await user.click(save()!);
    type(NOTE);
    control.intercept = () => undefined;
    students[0]!.observations = 'Versión nueva';
    await act(async () => slow.resolve(one(students[0]!)));
    expect(await screen.findByText('Cambios guardados.')).toBeInTheDocument();
    expect(box()).toHaveValue(NOTE);
    expect(save()).toBeInTheDocument();
    expect(unload()).toBe(true);
  });

  it('un guardado que falla se dice y conserva el texto', async () => {
    const { user, control } = await open();
    control.intercept = (_route, init) => (init.method === 'PATCH' ? offline() : undefined);
    type('No se pierde');
    await user.click(save()!);
    expect(await within(section()).findByRole('alert')).toHaveTextContent('El servidor no responde.');
    expect(screen.queryByText('Cambios guardados.')).toBeNull();
    expect(box()).toHaveValue('No se pierde');
    expect(save()).toBeInTheDocument();
    expect(unload()).toBe(true);
  });

  it('si el curso se archivó mientras escribía, el texto queda a la vista para copiarlo o descartarlo', async () => {
    const changes: Partial<Course> = {};
    const app = setup({ students: [ana(), bruno()], path: studentPath(ANA), courseChanges: changes });
    await findBox();
    type('Lo que estaba escribiendo');
    app.control.intercept = (_route, init) => {
      if (init.method !== 'PATCH') return undefined;
      changes.archivedAt = '2027-03-01T10:00:00.000Z';
      return failure(409, 'COURSE_ARCHIVED', 'El curso está archivado.');
    };
    await app.user.click(save()!);
    expect(await within(panel()).findByRole('button', { name: 'Restaurar curso' })).toBeInTheDocument();
    expect(box()).toHaveValue('Lo que estaba escribiendo');
    expect(box()).toHaveAttribute('readonly');
    expect(save()).toBeNull();
    expect(within(section()).getByRole('alert')).toHaveTextContent('El curso está archivado.');
    await app.user.click(within(section()).getByRole('button', { name: 'Descartar' }));
    expect(within(section()).queryByRole('textbox')).toBeNull();
    expect(section()).toHaveTextContent('Participa en clase.');
    expect(unload()).toBe(false);
  });

  it('con un texto sin guardar no se archiva al alumno', async () => {
    await open();
    const archive = () => within(panel()).getByRole('button', { name: 'Archivar alumno' });
    type('Borrador');
    expect(archive()).toBeDisabled();
    expect(archive()).toHaveAccessibleDescription(
      'Para archivar, primero guardá o cancelá las observaciones.',
    );
    type(NOTE);
    expect(archive()).toBeEnabled();
  });

  it('el contador aparece solo cerca del límite, y pasado no se manda', async () => {
    const { user, writes } = await open();
    type('a'.repeat(4499));
    expect(box()).not.toHaveAccessibleDescription();
    type('a'.repeat(4500));
    expect(box()).toHaveAccessibleDescription('4500 de 5000 caracteres.');
    type('a'.repeat(5001));
    expect(box()).toHaveValue('a'.repeat(5001));
    await user.click(save()!);
    expect(box()).toHaveAccessibleDescription(/Las observaciones admiten hasta 5000 caracteres\./);
    expect(box()).toHaveAttribute('aria-invalid', 'true');
    expect(box()).toHaveFocus();
    expect(writes(`/students/${ANA}`)).toEqual([]);
    type('a'.repeat(5000));
    expect(box()).not.toHaveAttribute('aria-invalid');
  });

  it('un carácter invisible se rechaza sin mandar nada', async () => {
    const { user, writes } = await open();
    type('Trae\u202e la carpeta');
    await user.click(save()!);
    expect(box()).toHaveAccessibleDescription('El texto tiene caracteres no permitidos.');
    expect(writes(`/students/${ANA}`)).toEqual([]);
  });

  it('el texto hostil es texto', async () => {
    const hostile = '<img src=x onerror=alert(1)>\n<b>negrita</b>';
    await open({ observations: hostile });
    expect(box()).toHaveValue(hostile);
    expect(panel().querySelector('img, b')).toBeNull();
  });

  it.each([
    ['el alumno', { archived: true }, {}],
    ['el curso', {}, { archivedAt: '2027-03-01T10:00:00.000Z' }],
  ])('con %s archivado se leen, con sus renglones, y no se editan', async (_case, changes, courseChanges) => {
    const hostile = 'Primera\n\n\t<img src=x>';
    setup({
      students: [ana({ ...changes, observations: hostile })],
      path: studentPath(ANA),
      courseChanges,
    });
    const region = await screen.findByRole('region', { name: 'Observaciones' });
    const text = await within(region).findByText(/Primera/);
    expect(text.textContent).toBe(hostile);
    expect(text).toHaveClass('whitespace-pre-wrap');
    expect(region.querySelector('img')).toBeNull();
    expect(within(region).queryByRole('textbox')).toBeNull();
    expect(within(region).queryByRole('button')).toBeNull();
  });

  it('archivado y sin observaciones lo dice', async () => {
    setup({ students: [ana({ archived: true, observations: '' })], path: studentPath(ANA) });
    expect(await screen.findByText('Sin observaciones.')).toBeInTheDocument();
  });
});

describe('eliminar un alumno para siempre', () => {
  const WHO = 'a Acosta, Ana';
  const ask = () => screen.queryByRole('dialog', { name: `¿Eliminar para siempre ${WHO}?` });
  const confirm = () => within(ask()!).getByRole('button', { name: 'Eliminar para siempre' });
  const typeName = (value: string) =>
    fireEvent.change(within(ask()!).getByRole('textbox'), { target: { value } });
  const archivedAna = () => ({ ...row(ANA, 'Ana', 'Acosta', { '1/exam': 8 }), archived: true });
  const bruno = () => row(BRUNO, 'Bruno', 'Benítez');

  async function openList(changes: Partial<Course> = {}) {
    const app = setup({ students: [archivedAna(), bruno()], courseChanges: changes });
    await app.user.click(await screen.findByRole('button', { name: 'Alumnos archivados (1)' }));
    return app;
  }
  const fromList = () =>
    screen.getByRole('button', { name: `Eliminar para siempre ${WHO}` });

  it('no aparece en la lista activa ni en el panel de un alumno activo', async () => {
    const { user } = await openList();
    // Solo el de la lista de archivados.
    expect(screen.getAllByRole('button', { name: /Eliminar para siempre/ })).toHaveLength(1);
    expect(table().textContent).not.toContain('Eliminar');
    await user.click(screen.getByRole('button', { name: 'Benítez, Bruno' }));
    await findPanel(/Benítez/);
    expect(within(panel(/Benítez/)).queryByRole('button', { name: /Eliminar/ })).toBeNull();
  });

  it('desde la lista: dice qué se pierde, pide el apellido y recién entonces elimina', async () => {
    const { user, writes, students } = await openList();
    await user.click(fromList());
    expect(ask()).toHaveAccessibleDescription(
      'Se borran su nombre, todas sus notas y sus observaciones de 3° B Matemática. No se puede deshacer.',
    );
    expect(within(ask()!).getByRole('textbox')).toHaveFocus();
    typeName('Benítez');
    expect(confirm()).toBeDisabled();
    await user.type(within(ask()!).getByRole('textbox'), '{Enter}');
    expect(writes(`/students/${ANA}`)).toEqual([]);

    typeName(' ACOSTA ');
    await user.click(confirm());
    expect(await screen.findByText('Se eliminó a Acosta, Ana.')).toBeInTheDocument();
    expect(writes(`/students/${ANA}`)).toEqual(['DELETE']);
    expect(ask()).toBeNull();
    expect(screen.queryByRole('button', { name: /Alumnos archivados/ })).toBeNull();
    expect(screen.queryByText(/Acosta, Ana(?!\.)/)).toBeNull();
    await waitFor(() => expect(screen.getByRole('main')).toHaveFocus());
    expect(students.map((student) => student.id)).toEqual([BRUNO]);
  });

  it('desde su panel, que se cierra', async () => {
    const { user, writes } = setup({
      students: [archivedAna(), bruno()],
      entries: [COURSE_PATH, studentPath(ANA)],
    });
    await findPanel();
    await user.click(within(panel()).getByRole('button', { name: 'Eliminar para siempre' }));
    typeName('acosta');
    await user.click(confirm());
    expect(await screen.findByText('Se eliminó a Acosta, Ana.')).toBeInTheDocument();
    expect(writes(`/students/${ANA}`)).toEqual(['DELETE']);
    expect(location()).toBe(COURSE_PATH);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryByText(/No encontramos ese alumno/)).toBeNull();
    await waitFor(() => expect(screen.getByRole('main')).toHaveFocus());
  });

  it('si falla, lo dice y no saca nada de la pantalla', async () => {
    const { user, control, students } = await openList();
    control.intercept = (_path, init) => (init.method === 'DELETE' ? offline() : undefined);
    await user.click(fromList());
    typeName('Acosta');
    await user.click(confirm());
    expect(await within(ask()!).findByRole('alert')).toHaveTextContent('El servidor no responde.');
    expect(screen.getByRole('button', { name: 'Restaurar a Acosta, Ana' })).toBeInTheDocument();
    expect(screen.queryByText('Se eliminó a Acosta, Ana.')).toBeNull();
    expect(students).toHaveLength(2);
    await user.click(within(ask()!).getByRole('button', { name: 'Cancelar' }));
    expect(fromList()).toHaveFocus();
  });

  it('si se pierde la respuesta, reintentar lo da por eliminado', async () => {
    const { user, control, students, writes } = await openList();
    await user.click(fromList());
    let deleted = false;
    control.intercept = (_path, init) => {
      if (init.method !== 'DELETE') return undefined;
      if (deleted) return failure(404, 'NOT_FOUND', 'Recurso no encontrado.');
      deleted = true;
      students.splice(0, 1);
      throw new TypeError('Failed to fetch');
    };
    typeName('Acosta');
    await user.click(confirm());
    expect(await within(ask()!).findByRole('alert')).toHaveTextContent('No se pudo conectar.');
    await user.click(confirm());
    expect(await screen.findByText('Se eliminó a Acosta, Ana.')).toBeInTheDocument();
    expect(writes(`/students/${ANA}`)).toEqual(['DELETE', 'DELETE']);
    expect(ask()).toBeNull();
    expect(screen.queryByRole('button', { name: /Acosta/ })).toBeNull();
  });

  it('si se eliminó pero no se puede releer, igual sale de la pantalla', async () => {
    const { user, control } = await openList();
    await user.click(fromList());
    control.intercept = (_path, init) => (init.method === 'DELETE' ? undefined : offline());
    typeName('Acosta');
    await user.click(confirm());
    expect(await screen.findByText('Se eliminó a Acosta, Ana.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Acosta/ })).toBeNull();
  });

  it('atrás del navegador cierra la confirmación sin eliminar', async () => {
    const { user, writes } = setup({
      students: [archivedAna(), bruno()],
      entries: [COURSE_PATH, studentPath(ANA)],
    });
    await findPanel();
    await user.click(within(panel()).getByRole('button', { name: 'Eliminar para siempre' }));
    typeName('Acosta');
    fireEvent.click(back());
    await waitFor(() => expect(location()).toBe(COURSE_PATH));
    expect(ask()).toBeNull();
    expect(writes(`/students/${ANA}`)).toEqual([]);
  });

  it('con el pedido en camino, "atrás" no la cierra: si falla, se entera', async () => {
    const { user, control } = setup({
      students: [archivedAna(), bruno()],
      entries: [COURSE_PATH, studentPath(ANA)],
    });
    await findPanel();
    await user.click(within(panel()).getByRole('button', { name: 'Eliminar para siempre' }));
    typeName('Acosta');
    const slow = deferred<Response>();
    control.intercept = (_path, init) => (init.method === 'DELETE' ? slow.promise : undefined);
    await user.click(confirm());
    fireEvent.click(back());
    await waitFor(() => expect(location()).toBe(COURSE_PATH));
    await act(async () => slow.resolve(offline()));
    expect(await within(ask()!).findByRole('alert')).toHaveTextContent('El servidor no responde.');
  });

  it.each([
    ['archivado', true],
    ['activo', false],
  ])('en un curso archivado, un alumno %s', async (_case, isArchived) => {
    setup({
      students: [{ ...row(ANA, 'Ana', 'Acosta'), archived: isArchived }],
      courseChanges: { archivedAt: '2027-03-01T10:00:00.000Z' },
      path: studentPath(ANA),
    });
    await findPanel();
    if (isArchived) {
      expect(within(panel()).getByRole('button', { name: 'Eliminar para siempre' })).toBeEnabled();
    } else {
      // El del curso, arriba, sí está: acá se mira el del alumno.
      expect(within(panel()).queryByRole('button', { name: /Eliminar/ })).toBeNull();
    }
  });

  it('otra pestaña que vuelve a la ventana deja de verlo', async () => {
    const { students } = await openList();
    students.splice(0, 1);
    await act(async () => void window.dispatchEvent(new Event('focus')));
    await waitFor(() => expect(screen.queryByRole('button', { name: /Acosta/ })).toBeNull());
  });

  it('una nota que falló para un alumno ya eliminado se puede descartar del aviso', async () => {
    const { user, control } = setup({ path: studentPath(ANA) });
    await findPanel();
    control.intercept = (route) =>
      route === gradePath(ANA) ? failure(404, 'NOT_FOUND', 'Recurso no encontrado.') : undefined;
    await user.click(cell(EXAM));
    await user.keyboard('9');
    await within(panel()).findByRole('alert');
    await user.click(screen.getByRole('button', { name: 'Cerrar' }));
    const banner = screen.getByRole('alert');
    await user.click(within(banner).getByRole('button', { name: 'Descartar' }));
    expect(screen.queryByRole('alert')).toBeNull();
    expect(unload()).toBe(false);
  });

  it('el aviso de otro fallo no ofrece descartar', async () => {
    const { user, control } = setup({ path: studentPath(ANA) });
    await findPanel();
    control.intercept = (route) => (route === gradePath(ANA) ? offline() : undefined);
    await user.click(cell(EXAM));
    await user.keyboard('9');
    await within(panel()).findByRole('alert');
    await user.click(screen.getByRole('button', { name: 'Cerrar' }));
    expect(within(screen.getByRole('alert')).queryByRole('button', { name: 'Descartar' })).toBeNull();
  });
});

describe('archivar, con lo que dice y lo que falta guardar', () => {
  it('el texto dice que desde Archivados se puede eliminar para siempre', async () => {
    const { user } = setup({ path: studentPath(ANA) });
    await findPanel();
    await user.click(within(panel()).getByRole('button', { name: 'Archivar alumno' }));
    expect(screen.getByRole('dialog', { name: /¿Archivar/ })).toHaveAccessibleDescription(
      /Desde ahí también se puede eliminar para siempre\./,
    );
  });

  it.each(['Nombre', 'Apellido'])(
    'con el %s cambiado sin guardar no se archiva al alumno',
    async (label) => {
      const { user } = setup({ path: studentPath(ANA) });
      await findPanel();
      const input = within(panel()).getByLabelText(label, { selector: 'input' });
      const archive = () => within(panel()).getByRole('button', { name: 'Archivar alumno' });
      await user.type(input, 'x');
      expect(archive()).toBeDisabled();
      expect(archive()).toHaveAccessibleDescription(
        'Para archivar, primero guardá o cancelá los cambios del nombre.',
      );
      await user.click(within(panel()).getByRole('button', { name: 'Cancelar' }));
      expect(archive()).toBeEnabled();
    },
  );
});
