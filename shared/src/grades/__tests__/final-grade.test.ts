import { describe, expect, it } from 'vitest';
import { finalGrade, type GradeEntry } from '../index';

const score = (value: number): GradeEntry => ({ score: value, absent: false });
const absent: GradeEntry = { score: null, absent: true };

describe('finalGrade: ejemplos de intent.md §4 (aprueba con 7)', () => {
  it.each([
    ['aprueba de una', [score(8)], { status: 'passed', score: 8 }],
    ['aprueba y sube la nota', [score(7), score(9)], { status: 'passed', score: 9 }],
    ['aprueba en el recuperatorio', [score(4), score(7)], { status: 'passed', score: 7 }],
    ['no aprueba tras las tres', [score(3), score(5), score(6)], { status: 'failed', score: 6 }],
    ['ausente y después aprueba', [absent, score(8)], { status: 'passed', score: 8 }],
    ['nada cargado', [], { status: 'none' }],
  ])('%s', (_case, entries, expected) => {
    expect(finalGrade(entries, 7)).toEqual(expected);
  });
});

describe('finalGrade: límites', () => {
  it('con 7, un 6 no aprueba y un 7 sí', () => {
    expect(finalGrade([score(6)], 7)).toEqual({ status: 'failed', score: 6 });
    expect(finalGrade([score(7)], 7)).toEqual({ status: 'passed', score: 7 });
  });

  it('usa la nota de aprobación del curso', () => {
    expect(finalGrade([score(6)], 6)).toEqual({ status: 'passed', score: 6 });
    expect(finalGrade([score(7)], 8)).toEqual({ status: 'failed', score: 7 });
  });

  it('un recuperatorio más bajo no baja la final', () => {
    expect(finalGrade([score(9), score(2)], 7)).toEqual({ status: 'passed', score: 9 });
  });

  it('todo lo cargado ausente muestra ausente', () => {
    expect(finalGrade([absent], 7)).toEqual({ status: 'absent' });
    expect(finalGrade([absent, absent, absent], 7)).toEqual({ status: 'absent' });
  });

  it('el ausente no cuenta como cero', () => {
    expect(finalGrade([score(1), absent], 1)).toEqual({ status: 'passed', score: 1 });
  });
});
