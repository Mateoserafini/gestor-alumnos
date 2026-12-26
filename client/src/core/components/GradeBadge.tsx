import type { FinalGrade } from '@gestora/shared/grades';
import { Check, Minus, X } from 'lucide-react';

// Cada estado se distingue por forma e ícono además del color.
const STYLES = {
  passed: { Icon: Check, className: 'border-transparent bg-pass-soft text-pass' },
  failed: { Icon: X, className: 'border-solid border-fail bg-sheet text-fail' },
  absent: { Icon: null, className: 'border-dashed border-absent bg-absent-soft text-absent' },
  none: { Icon: Minus, className: 'border-transparent text-muted' },
};

function describe(grade: FinalGrade): { spoken: string; shown: string } {
  switch (grade.status) {
    case 'passed':
      return { spoken: `Aprobado, ${grade.score}`, shown: String(grade.score) };
    case 'failed':
      return { spoken: `No aprobado, ${grade.score}`, shown: String(grade.score) };
    case 'absent':
      return { spoken: 'Ausente', shown: 'Aus.' };
    case 'none':
      return { spoken: 'Sin nota', shown: '' };
  }
}

export function GradeBadge({ grade }: { grade: FinalGrade }) {
  const { Icon, className } = STYLES[grade.status];
  const { spoken, shown } = describe(grade);
  return (
    <span
      title={spoken}
      className={`inline-flex h-8 w-14 shrink-0 items-center justify-center rounded-field border-2 text-base font-bold tabular-nums ${className}`}
    >
      <span aria-hidden="true" className="inline-flex items-center gap-1">
        {Icon && <Icon className="size-3.5" strokeWidth={3} />}
        {shown}
      </span>
      <span className="sr-only">{spoken}</span>
    </span>
  );
}
