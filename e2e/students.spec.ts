import { expect, test, type Page } from '@playwright/test';
import { tokenFor, verifyFromCheckEmail } from './mail';

// Todo inventado; cada corrida usa cuentas distintas.
const PASSWORD = 'clave-de-prueba-123';

async function register(page: Page, email: string) {
  await page.goto('/register');
  await page.getByLabel('Nombre').fill('Profe Inventada');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Contraseña', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Crear cuenta' }).click();
  await verifyFromCheckEmail(page, email, PASSWORD);
  await expect(page.getByRole('heading', { name: 'Todavía no tenés cursos' })).toBeVisible();
}

async function createCourse(page: Page) {
  await page.getByRole('button', { name: 'Crear curso' }).click();
  const form = page.getByRole('dialog', { name: 'Crear curso' });
  await form.getByLabel('Colegio').fill('Colegio del Aromo');
  await form.getByLabel('Materia').fill('Matemática');
  await form.getByLabel('Año y división').fill('3° B');
  await form.getByLabel('Año y división').press('Enter');
  await expect(form).toBeHidden();
  await page.getByRole('link', { name: /3° B/ }).click();
  await expect(page.getByRole('heading', { name: 'Todavía no hay alumnos' })).toBeVisible();
}

const table = (page: Page) =>
  page.getByRole('table', { name: 'Nota final de cada núcleo por alumno' });
const row = (page: Page, name: string) =>
  table(page)
    .getByRole('row')
    .filter({ has: page.getByRole('button', { name, exact: true }) });
const panel = (page: Page, name: string) => page.getByRole('dialog', { name });
const cell = (page: Page, nucleus: number, attempt: string) =>
  page.getByRole('combobox', { name: `Núcleo ${nucleus}, ${attempt}`, exact: true });
/** La nota final de un núcleo, como la dice el lector de pantalla. */
const finals = (page: Page, student: string) =>
  row(page, student).locator('td span.sr-only').allTextContents();
const panelFinal = (page: Page, nucleus: number) =>
  page
    .getByRole('dialog')
    .getByRole('row')
    .filter({ has: cell(page, nucleus, 'evaluación') })
    .locator('th span.sr-only');

const EXPECTED = [
  'Aprobado, 8',
  'Aprobado, 9',
  'Aprobado, 7',
  'No aprobado, 6',
  'Ausente',
  'Aprobado, 10',
  'Sin nota',
  'Sin nota',
];

async function noHorizontalScroll(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
}

test('cargar alumnos y notas, corregir un fallo, archivar y restaurar', async ({
  page,
  browser,
}, testInfo) => {
  // Recorre toda la pantalla y tarda casi los 30 s de siempre con la suite entera en paralelo.
  test.setTimeout(60_000);
  const run = `${testInfo.project.name}-${Date.now()}`;
  await register(page, `alumnos-${run}@example.com`);
  await createCourse(page);
  const courseUrl = page.url();

  // Tres alumnos, solo con el teclado.
  await page.getByRole('button', { name: 'Agregar alumno' }).press('Enter');
  const add = panel(page, 'Agregar alumno');
  await expect(add.getByLabel('Nombre')).toBeFocused();
  for (const [first, last] of [
    ['Bruno', 'Benítez'],
    ['Ana', 'Acosta'],
    ['Carla', 'Cabrera'],
  ] as const) {
    await page.keyboard.type(first);
    await page.keyboard.press('Tab');
    await page.keyboard.type(last);
    await page.keyboard.press('Enter');
    await expect(add.getByText(`Agregaste a ${last}, ${first}.`)).toBeVisible();
    await expect(add.getByLabel('Nombre')).toBeFocused();
    await expect(add.getByLabel('Nombre')).toHaveValue('');
  }
  await page.keyboard.press('Escape');
  await expect(add).toHaveCount(0);
  await expect(table(page).getByRole('button')).toHaveText([
    'Acosta, Ana',
    'Benítez, Bruno',
    'Cabrera, Carla',
  ]);
  await noHorizontalScroll(page);

  // El panel: la misma pantalla, con su dirección.
  await table(page).getByRole('button', { name: 'Acosta, Ana' }).click();
  await expect(page).toHaveURL(/\/students\/[0-9a-f-]{36}$/);
  const studentUrl = page.url();
  const ana = panel(page, 'Acosta, Ana');
  await expect(ana).toBeVisible();
  if (testInfo.project.name === 'desktop') await expect(table(page)).toBeVisible();
  else await expect(table(page)).toBeHidden();

  // Aprobado, sube la nota, aprueba en el recuperatorio, no aprueba, ausente y un 10.
  await cell(page, 1, 'evaluación').focus();
  await page.keyboard.press('8');
  await page.keyboard.press('Enter');
  await expect(cell(page, 2, 'evaluación')).toBeFocused();
  await page.keyboard.press('7');
  await page.keyboard.press('Tab');
  await page.keyboard.press('9');
  await cell(page, 3, 'evaluación').focus();
  await page.keyboard.press('4');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('7');
  await cell(page, 4, 'evaluación').focus();
  await page.keyboard.press('3');
  await page.keyboard.press('Tab');
  await page.keyboard.press('5');
  await page.keyboard.press('Tab');
  await page.keyboard.press('6');
  await cell(page, 5, 'evaluación').focus();
  await page.keyboard.press('a');
  await page.keyboard.press('Enter');
  await page.keyboard.type('10');
  await expect(cell(page, 6, 'evaluación')).toHaveValue('10');
  await expect(cell(page, 1, 'recuperatorio 1')).toHaveAccessibleDescription('Opcional');
  // Con la lista del sistema (mouse o dedo).
  await cell(page, 7, 'evaluación').selectOption('2');
  await expect(panelFinal(page, 7)).toHaveText('No aprobado, 2');
  await cell(page, 7, 'evaluación').focus();
  await page.keyboard.press('Delete');
  for (const [index, final] of EXPECTED.entries()) {
    await expect(panelFinal(page, index + 1)).toHaveText(final);
  }
  await expect(ana.getByText('Las notas se guardan solas.')).toBeVisible();
  await noHorizontalScroll(page);

  // En una notebook de 1366x768 se ven los ocho núcleos sin desplazar; con el dedo, 44px.
  if (testInfo.project.name === 'desktop') {
    await page.setViewportSize({ width: 1366, height: 768 });
    await cell(page, 1, 'evaluación').focus();
    await expect(cell(page, 8, 'recuperatorio 2')).toBeInViewport({ ratio: 1 });
    await page.setViewportSize({ width: 1440, height: 900 });
  } else {
    expect((await cell(page, 8, 'evaluación').boundingBox())!.height).toBeGreaterThanOrEqual(44);
  }

  // Recargar y entrar directo por la dirección conservan todo.
  await page.reload();
  await expect(cell(page, 6, 'evaluación')).toHaveValue('10');
  await page.goto(courseUrl);
  await expect.poll(() => finals(page, 'Acosta, Ana')).toEqual(EXPECTED);
  await page.goto(studentUrl);
  await expect(cell(page, 4, 'recuperatorio 2')).toHaveValue('6');

  // Siguiente y anterior sin cerrar; "atrás" cierra el panel.
  await page.getByRole('button', { name: 'Alumno siguiente' }).click();
  await expect(panel(page, 'Benítez, Bruno')).toBeVisible();
  await expect(cell(page, 1, 'evaluación')).toHaveValue('');
  await page.getByRole('button', { name: 'Cerrar', exact: true }).click();
  await table(page).getByRole('button', { name: 'Acosta, Ana' }).click();
  await page.getByRole('button', { name: 'Alumno siguiente' }).click();
  await page.goBack();
  await expect(page).toHaveURL(courseUrl);
  await expect(page.getByRole('dialog')).toHaveCount(0);

  // Un nombre a medio cambiar: "atrás" y recargar preguntan.
  await table(page).getByRole('button', { name: 'Cabrera, Carla' }).click();
  const firstName = page.getByRole('dialog').getByLabel('Nombre');
  await firstName.fill('Carlota');
  await page.goBack();
  const discard = panel(page, '¿Descartar los cambios?');
  await expect(discard).toBeVisible();
  await discard.getByRole('button', { name: 'Cancelar' }).click();
  await expect(firstName).toHaveValue('Carlota');
  const unload = page.waitForEvent('dialog');
  // La recarga queda frenada por el aviso del navegador: no se espera a que termine.
  void page.evaluate(() => location.reload());
  const warning = await unload;
  expect(warning.type()).toBe('beforeunload');
  await warning.dismiss();
  await expect(firstName).toHaveValue('Carlota');
  await page.getByRole('button', { name: 'Guardar' }).click();
  await expect(panel(page, 'Cabrera, Carlota')).toBeVisible();

  // Un guardado que falla se ve como tal, no se pierde y se reintenta.
  const failing = '**/grades/1/exam';
  await page.route(failing, (route) => route.abort('connectionfailed'));
  await cell(page, 1, 'evaluación').focus();
  await page.keyboard.press('9');
  const alert = page.getByRole('dialog').getByRole('alert');
  await expect(alert).toContainText('No se guardó la evaluación del núcleo 1.');
  await expect(cell(page, 1, 'evaluación')).toHaveAttribute('data-state', 'failed');
  await expect(panelFinal(page, 1)).toHaveText('Sin nota');
  await page.getByRole('button', { name: 'Cerrar', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText(
    'Hay 1 nota sin guardar: Cabrera, Carlota.',
  );
  await expect(row(page, 'Cabrera, Carlota')).toContainText('Sin guardar');
  await expect.poll(async () => (await finals(page, 'Cabrera, Carlota'))[0]).toBe('Sin nota');
  await page.unroute(failing);
  await page.getByRole('button', { name: 'Reintentar' }).click();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect.poll(async () => (await finals(page, 'Cabrera, Carlota'))[0]).toBe('Aprobado, 9');
  await page.reload();
  await expect.poll(async () => (await finals(page, 'Cabrera, Carlota'))[0]).toBe('Aprobado, 9');

  // Un 10 manda un solo pedido: si falla y se descarta, no queda un 1 guardado.
  await table(page).getByRole('button', { name: 'Cabrera, Carlota' }).click();
  const second = cell(page, 2, 'evaluación');
  const sent: unknown[] = [];
  await page.route('**/grades/2/exam', (route) => {
    sent.push(route.request().postDataJSON());
    return route.abort('connectionfailed');
  });
  await second.focus();
  await page.keyboard.type('10');
  await expect(alert).toContainText('No se guardó la evaluación del núcleo 2.');
  await page.waitForTimeout(1500);
  expect(sent).toEqual([{ score: 10 }]);
  await alert.getByRole('button', { name: 'Descartar' }).click();
  await expect(second).toHaveValue('');
  await page.unroute('**/grades/2/exam');
  // Un 1 solo se guarda un momento después.
  await second.focus();
  await page.keyboard.press('1');
  await expect(second).toHaveAttribute('data-state', 'waiting');
  await expect(panelFinal(page, 2)).toHaveText('No aprobado, 1');

  // La misma evaluación para todo el curso, sin salir del casillero.
  await page.keyboard.press('PageUp');
  await expect(panel(page, 'Benítez, Bruno')).toBeVisible();
  await expect(second).toBeFocused();
  await page.keyboard.press('8');
  await page.keyboard.press('PageDown');
  await expect(panel(page, 'Cabrera, Carlota')).toBeVisible();
  await expect(second).toBeFocused();
  // Estas teclas el navegador las usaría para cambiar la nota.
  await page.keyboard.press('End');
  await page.keyboard.press('Home');
  await expect(second).toHaveValue('1');
  await page.getByRole('button', { name: 'Alumno anterior' }).click();
  await expect(second).toBeFocused();
  await expect(second).toHaveValue('8');
  await page.getByRole('button', { name: 'Cerrar', exact: true }).click();

  // Archivar y restaurar: no se pierde nada.
  await table(page).getByRole('button', { name: 'Acosta, Ana' }).click();
  await ana.getByRole('button', { name: 'Archivar alumno' }).click();
  const confirm = panel(page, '¿Archivar a Acosta, Ana?');
  await expect(confirm).toContainText('No se pierde nada');
  await confirm.getByRole('button', { name: 'Archivar' }).click();
  await expect(page).toHaveURL(courseUrl);
  await expect(row(page, 'Acosta, Ana')).toHaveCount(0);
  await page.getByRole('button', { name: 'Alumnos archivados (1)' }).click();
  await page.getByRole('button', { name: 'Acosta, Ana', exact: true }).click();
  await expect(ana.getByText(/Este alumno está archivado/)).toBeVisible();
  await expect(ana.getByRole('combobox')).toHaveCount(0);
  await ana.getByRole('button', { name: 'Restaurar', exact: true }).click();
  await expect(cell(page, 6, 'evaluación')).toHaveValue('10');
  await ana.getByRole('button', { name: 'Cerrar', exact: true }).click();
  await expect.poll(() => finals(page, 'Acosta, Ana')).toEqual(EXPECTED);

  // Otra profesora no ve nada de esto.
  const context = await browser.newContext(testInfo.project.use);
  const stranger = await context.newPage();
  await register(stranger, `ajena-${run}@example.com`);
  await stranger.goto(studentUrl);
  await expect(
    stranger.getByRole('heading', { name: 'No encontramos ese curso' }),
  ).toBeVisible();
  await expect(stranger.getByText('Acosta')).toHaveCount(0);
  await context.close();
});

test('una evaluación para 28 alumnos tecleada sin esperar queda tal cual', async ({
  page,
}, testInfo) => {
  test.setTimeout(60_000);
  // El curso se arma por la API, con la cuenta que después usa el navegador.
  const headers = { Origin: testInfo.project.use.baseURL! };
  const email = `curso-${testInfo.project.name}-${testInfo.repeatEachIndex}-${Date.now()}@example.com`;
  const registered = await page.request.post('/api/v1/auth/register', {
    headers,
    data: {
      name: 'Profe Inventada',
      email,
      password: PASSWORD,
    },
  });
  expect(registered.status()).toBe(201);
  // Verificar cierra la sesión del registro y abre otra: se sigue con la nueva.
  const verified = await page.request.post('/api/v1/auth/verify-email', {
    headers,
    data: { token: await tokenFor(email), password: PASSWORD },
  });
  expect(verified.ok()).toBe(true);
  const token: string = (await verified.json()).data.accessToken;
  const api = async (path: string, data?: object) => {
    const response = await page.request.fetch(`/api/v1${path}`, {
      method: data ? 'POST' : 'GET',
      data,
      headers: { ...headers, Authorization: `Bearer ${token}` },
    });
    expect(response.ok()).toBe(true);
    return (await response.json()).data;
  };
  const { course } = await api('/courses', {
    school: 'Colegio del Aromo',
    gradeDivision: '3° B',
    schoolYear: 2027,
    color: '#b1d1ff',
    icon: 'calculator',
  });
  const ids: string[] = [];
  for (let number = 1; number <= 28; number++) {
    const { student } = await api(`/courses/${course.id}/students`, {
      firstName: 'Inventado',
      lastName: `Prueba ${String(number).padStart(2, '0')}`,
    });
    ids.push(student.id);
  }

  const writes: string[] = [];
  page.on('request', (request) => {
    if (!/\/api\/v1\/students\/.+\/grades\//.test(request.url())) return;
    writes.push(`${request.url().split('/students/')[1]} ${request.postData()}`);
  });
  await page.goto(`/courses/${course.id}/students/${ids[0]}`);
  await cell(page, 1, 'evaluación').focus();

  // Sin ninguna espera entre teclas ni al pasar de alumno.
  const typed = ids.map((_, index) => ['10', '7', '1', 'a'][index % 4]!);
  for (const [index, keys] of typed.entries()) {
    for (const key of keys) await page.keyboard.press(key);
    if (index < typed.length - 1) await page.keyboard.press('PageDown');
  }
  await expect(panel(page, 'Prueba 28, Inventado')).toBeVisible();
  await expect(cell(page, 1, 'evaluación')).toBeFocused();

  type Attempt = { score: number | null; absent: boolean } | null;
  type Saved = { id: string; nuclei: { nucleus: number; attempts: Record<string, Attempt> }[] };
  /** Todo lo cargado de cada alumno, leído de la base por la API. */
  const stored = async () => {
    const { students } = (await api(`/courses/${course.id}/students`)) as { students: Saved[] };
    return ids.map((id) =>
      students
        .find((student) => student.id === id)!
        .nuclei.flatMap(({ nucleus, attempts }) =>
          Object.entries(attempts).flatMap(([attempt, value]) =>
            value ? [`${nucleus} ${attempt} ${value.absent ? 'a' : value.score}`] : [],
          ),
        ),
    );
  };
  await expect.poll(stored).toEqual(typed.map((value) => [`1 exam ${value}`]));
  // Un pedido por alumno: ningún 10 salió antes como 1.
  const sent = typed.map(
    (value, index) =>
      `${ids[index]}/grades/1/exam ${value === 'a' ? '{"absent":true}' : `{"score":${value}}`}`,
  );
  expect([...writes].sort()).toEqual(sent.sort());

  // Con un nombre sin guardar, Re Pág pregunta y lo que se siga escribiendo no se aplica.
  await page.getByRole('dialog').getByLabel('Nombre').fill('Otro');
  await cell(page, 2, 'evaluación').focus();
  for (const key of ['PageUp', '7', '1', '0', 'a']) await page.keyboard.press(key);
  const discard = panel(page, '¿Descartar los cambios?');
  await expect(discard).toBeVisible();
  await discard.getByRole('button', { name: 'Cancelar' }).click();
  await expect(panel(page, 'Prueba 28, Inventado')).toBeVisible();
  await page.waitForTimeout(1500);
  expect(writes).toHaveLength(28);
});

test('las observaciones de un alumno: escribir, recargar, editar y borrar', async ({
  page,
}, testInfo) => {
  test.setTimeout(60_000);
  await register(page, `observaciones-${testInfo.project.name}-${Date.now()}@example.com`);
  await createCourse(page);

  await page.getByRole('button', { name: 'Agregar alumno' }).click();
  const add = panel(page, 'Agregar alumno');
  await add.getByLabel('Nombre').fill('Ana');
  await add.getByLabel('Apellido').fill('Acosta');
  await add.getByLabel('Apellido').press('Enter');
  await expect(add.getByText('Agregaste a Acosta, Ana.')).toBeVisible();
  await add.getByRole('button', { name: 'Listo' }).click();

  await table(page).getByRole('button', { name: 'Acosta, Ana' }).click();
  const ana = panel(page, 'Acosta, Ana');
  const section = ana.getByRole('region', { name: 'Observaciones' });
  const box = section.getByRole('textbox', { name: 'Observaciones' });
  const save = section.getByRole('button', { name: 'Guardar' });

  // Escribir: las teclas de las notas, acá, solo escriben.
  await box.click();
  await page.keyboard.type('a10 participa en clase.');
  await page.keyboard.press('Enter');
  await page.keyboard.press('PageDown');
  await page.keyboard.type('Entregar el trabajo.');
  await expect(box).toHaveValue('a10 participa en clase.\nEntregar el trabajo.');
  await expect(cell(page, 1, 'evaluación')).toHaveValue('');
  await save.click();
  await expect(page.getByText('Cambios guardados.')).toBeVisible();
  await expect(save).toHaveCount(0);

  await page.reload();
  await expect(box).toHaveValue('a10 participa en clase.\nEntregar el trabajo.');

  // Editar, con un texto largo que se desplaza dentro del cuadro.
  const long = Array.from({ length: 40 }, (_, line) => `Renglón ${line + 1}.`).join('\n');
  await box.fill(long);
  await save.click();
  await expect(save).toHaveCount(0);
  await page.reload();
  await expect(box).toHaveValue(long);
  await noHorizontalScroll(page);

  // Borrar.
  await box.fill('');
  await save.click();
  await expect(save).toHaveCount(0);
  await page.reload();
  await expect(box).toHaveValue('');
});

test('archivar a un alumno, fallar el apellido y eliminarlo para siempre', async ({
  page,
}, testInfo) => {
  test.setTimeout(60_000);
  await register(page, `eliminar-alumno-${testInfo.project.name}-${Date.now()}@example.com`);
  await createCourse(page);
  const courseUrl = page.url();
  await page.getByRole('button', { name: 'Agregar alumno' }).click();
  const add = panel(page, 'Agregar alumno');
  for (const [first, last] of [
    ['Ana', 'Acosta'],
    ['Bruno', 'Benítez'],
  ] as const) {
    await add.getByLabel('Nombre').fill(first);
    await add.getByLabel('Apellido').fill(last);
    await add.getByLabel('Apellido').press('Enter');
    await expect(add.getByText(`Agregaste a ${last}, ${first}.`)).toBeVisible();
  }
  await add.getByRole('button', { name: 'Listo' }).click();

  await table(page).getByRole('button', { name: 'Benítez, Bruno' }).click();
  const studentUrl = page.url();
  const bruno = panel(page, 'Benítez, Bruno');
  await cell(page, 1, 'evaluación').selectOption('8');
  await expect(bruno.getByText('Las notas se guardan solas.')).toBeVisible();
  // Activo: no se puede eliminar.
  await expect(page.getByRole('button', { name: /Eliminar para siempre/ })).toHaveCount(0);
  await bruno.getByRole('button', { name: 'Archivar alumno' }).click();
  const archive = panel(page, '¿Archivar a Benítez, Bruno?');
  await expect(archive).toContainText('se puede eliminar para siempre');
  await archive.getByRole('button', { name: 'Archivar' }).click();
  await expect(row(page, 'Benítez, Bruno')).toHaveCount(0);

  await page.getByRole('button', { name: 'Alumnos archivados (1)' }).click();
  const trigger = page.getByRole('button', { name: 'Eliminar para siempre a Benítez, Bruno' });
  const ask = panel(page, '¿Eliminar para siempre a Benítez, Bruno?');
  const field = ask.getByRole('textbox');
  const confirm = ask.getByRole('button', { name: 'Eliminar para siempre' });
  await trigger.click();
  await expect(field).toBeFocused();
  await expect(confirm).toBeDisabled();
  await noHorizontalScroll(page);

  // Escape y un clic afuera cancelan.
  await page.keyboard.press('Escape');
  await expect(ask).toBeHidden();
  await expect(trigger).toBeFocused();
  await trigger.click();
  await page.mouse.click(5, 5);
  await expect(ask).toBeHidden();

  // Con otro apellido no se puede, tampoco con Enter.
  await trigger.click();
  await field.fill('Acosta');
  await field.press('Enter');
  await expect(confirm).toBeDisabled();
  await expect(ask).toBeVisible();
  await field.fill(' benitez ');
  await confirm.click();
  await expect(page.getByText('Se eliminó a Benítez, Bruno.')).toBeVisible();
  await expect(page.getByRole('button', { name: /Alumnos archivados/ })).toHaveCount(0);

  await page.reload();
  await expect(row(page, 'Acosta, Ana')).toBeVisible();
  await expect(page.getByText('Benítez')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /Alumnos archivados/ })).toHaveCount(0);
  await page.goto(studentUrl);
  await expect(page.getByText('No encontramos ese alumno en este curso.')).toBeVisible();
  expect(page.url()).not.toBe(courseUrl);
});
