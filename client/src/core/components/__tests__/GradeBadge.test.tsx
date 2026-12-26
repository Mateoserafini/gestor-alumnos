import type { FinalGrade } from '@gestora/shared/grades';
import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { GradeBadge } from '../GradeBadge';

const cases: [FinalGrade, string, string][] = [
  [{ status: 'passed', score: 8 }, 'Aprobado, 8', '8'],
  [{ status: 'failed', score: 5 }, 'No aprobado, 5', '5'],
  [{ status: 'absent' }, 'Ausente', 'Aus.'],
  [{ status: 'none' }, 'Sin nota', ''],
];

describe('GradeBadge', () => {
  it.each(cases)('%o se lee como "%s"', (grade, spoken, shown) => {
    const { container } = render(<GradeBadge grade={grade} />);
    expect(container.querySelector('.sr-only')).toHaveTextContent(spoken);
    expect(container.querySelector('[aria-hidden="true"]')?.textContent).toBe(shown);
  });

  it('distingue los cuatro estados sin depender del color', () => {
    const marks = cases.map(([grade]) => {
      const { container, unmount } = render(<GradeBadge grade={grade} />);
      const badge = container.firstElementChild as HTMLElement;
      const icon = badge.querySelector('svg')?.getAttribute('class') ?? 'sin ícono';
      const shape = badge.className.match(/border-(dashed|solid|transparent)/)?.[0] ?? '';
      unmount();
      return `${icon} ${shape}`;
    });
    expect(new Set(marks).size).toBe(4);
  });
});
