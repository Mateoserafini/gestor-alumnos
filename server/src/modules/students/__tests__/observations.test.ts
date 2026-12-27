import type { Course } from '@gestora/shared/courses';
import type { Student } from '@gestora/shared/students';
import { sql } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getDb } from '../../../config/db';
import { students } from '../../../db/schema/index';
import { createTeacher, resetTables } from '../../../test/helpers';
import {
  call,
  COURSE_ARCHIVED,
  createCourseAs,
  createStudentAs,
  NOT_FOUND,
  STUDENT_ARCHIVED,
} from '../../../test/teaching';

// Todo inventado.
const TEXT = 'Participa en clase.\n\n\tEntregar el trabajo práctico.';

let token: string;
let course: Course;
let student: Student;

beforeEach(async () => {
  await resetTables();
  token = (await createTeacher()).token;
  course = await createCourseAs(token);
  student = await createStudentAs(token, course.id);
});

const show = (as = token) => call('get', `/students/${student.id}`, as);
const patch = (body: object, as = token) => call('patch', `/students/${student.id}`, as).send(body);
const stored = () => getDb().select().from(students).orderBy(students.id);
const observations = async () => (await show()).body.data.student.observations as string;

describe('observaciones de un alumno', () => {
  it('nace sin observaciones', async () => {
    const res = await show();
    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.body.data.student).toEqual({ ...student, observations: '' });
    expect((await stored())[0]!.observations).toBe('');
  });

  it('se guardan y se leen con sus saltos de línea y tabulaciones, sin tocar el nombre', async () => {
    const res = await patch({ observations: TEXT });
    expect(res.status).toBe(200);
    expect(res.body.data.student).toEqual({ ...student, observations: TEXT });
    expect(await observations()).toBe(TEXT);
  });

  it('editar el nombre no las toca, y los saltos de Windows se guardan como uno', async () => {
    await patch({ observations: 'una\r\ndos' });
    const renamed = await patch({ firstName: 'Lu' });
    expect(renamed.body.data.student).toMatchObject({ firstName: 'Lu', observations: 'una\ndos' });
  });

  it.each(['', '   \n\t  '])('%j las borra', async (empty) => {
    await patch({ observations: TEXT });
    const res = await patch({ observations: empty });
    expect(res.status).toBe(200);
    expect(res.body.data.student.observations).toBe('');
    expect((await stored())[0]!.observations).toBe('');
  });

  it('no viajan en la lista, ni al cargar, archivar o restaurar', async () => {
    await patch({ observations: TEXT });
    const own = `/students/${student.id}`;
    const responses = [
      await call('get', `/courses/${course.id}/students`, token),
      await call('post', `/courses/${course.id}/students`, token).send({
        firstName: 'Bruno',
        lastName: 'Inventado',
        observations: 'No se carga al crear',
      }),
      await call('post', `${own}/archive`, token),
      await call('get', `/courses/${course.id}/students?archived=true`, token),
      await call('post', `${own}/restore`, token),
    ];
    for (const res of responses) {
      expect(res.status).toBeLessThan(300);
      expect(res.text).not.toContain('observations');
      expect(res.text).not.toContain('Participa');
    }
    expect((await stored()).map((row) => row.observations).sort()).toEqual(['', TEXT]);
  });

  it('admite 5000 caracteres y rechaza uno más sin cambiar nada', async () => {
    const longest = 'ñ'.repeat(5000);
    expect((await patch({ observations: longest })).status).toBe(200);
    expect(await observations()).toBe(longest);
    const before = await stored();
    const res = await patch({ observations: `${longest}a`, firstName: 'Otra' });
    expect(res.status).toBe(400);
    expect(res.body.error).toMatchObject({
      code: 'VALIDATION_ERROR',
      message: 'Las observaciones admiten hasta 5000 caracteres.',
    });
    expect(await stored()).toEqual(before);
  });

  it('rechaza controles, invisibles y marcas de dirección sin guardar ni registrar', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    await patch({ observations: TEXT });
    const before = await stored();
    for (const hidden of ['\u0000', '\u0007', '\u001b', '\u007f', '\u200b', '\u202e', '\u2066', '\u2028']) {
      const res = await patch({ observations: `Trae${hidden}la carpeta` });
      expect(res.status, JSON.stringify(hidden)).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
      expect(res.body.error.message).toBe('El texto tiene caracteres no permitidos.');
      expect(res.text).not.toContain('carpeta');
    }
    expect(await stored()).toEqual(before);
    expect(log).not.toHaveBeenCalled();
    log.mockRestore();
  });

  it('el texto hostil se guarda tal cual', async () => {
    const hostile = "<script>alert(1)</script>\n'; drop table students; --\n${7*7} %_\\";
    expect((await patch({ observations: hostile })).body.data.student.observations).toBe(hostile);
    expect(await observations()).toBe(hostile);
  });

  it('otra profesora no las lee ni las cambia', async () => {
    await patch({ observations: TEXT });
    const other = (await createTeacher()).token;
    const before = await stored();
    for (const res of [await show(other), await patch({ observations: 'Ajena' }, other)]) {
      expect(res.status).toBe(404);
      expect(res.body).toEqual(NOT_FOUND);
    }
    expect(await stored()).toEqual(before);
  });

  it.each([
    ['el alumno', () => `/students/${student.id}/archive`, STUDENT_ARCHIVED],
    ['el curso', () => `/courses/${course.id}/archive`, COURSE_ARCHIVED],
  ])('con %s archivado se leen pero no se cambian', async (_case, path, error) => {
    await patch({ observations: TEXT });
    expect((await call('post', path(), token)).status).toBe(200);
    const before = await stored();
    for (const text of ['Otra', '']) {
      const res = await patch({ observations: text });
      expect(res.status).toBe(409);
      expect(res.body).toEqual(error);
    }
    expect(await stored()).toEqual(before);
    expect(await observations()).toBe(TEXT);
  });
});

describe('observaciones y logs', () => {
  afterEach(async () => {
    await getDb().execute(sql`drop trigger if exists observaciones_prueba on students`);
    await getDb().execute(sql`drop function if exists observaciones_prueba()`);
  });

  it('un error de la base no deja el texto en el log ni en la respuesta', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    await getDb().execute(sql`create function observaciones_prueba() returns trigger language plpgsql
      as $$ begin raise exception 'falla con %', new.observations; end $$`);
    await getDb().execute(sql`create trigger observaciones_prueba before update on students
      for each row execute function observaciones_prueba()`);

    const res = await patch({ observations: 'Texto privado inventado' });

    expect(res.status).toBe(500);
    expect(res.text).not.toContain('privado');
    expect(log).toHaveBeenCalled();
    expect(JSON.stringify(log.mock.calls)).not.toContain('privado');
    log.mockRestore();
  });
});
