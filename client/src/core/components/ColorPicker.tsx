import { Check } from 'lucide-react';
import { COURSE_COLORS, courseFaceStyle } from '../design/courseColors';
import { RadioTiles } from './RadioTiles';

export function ColorPicker(props: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
}) {
  return (
    <RadioTiles
      {...props}
      tiles={COURSE_COLORS.map((color) => ({
        value: color.value,
        name: color.name,
        style: courseFaceStyle(color.value),
        className: `course-face ${color.value === props.value ? 'border-2 border-ink' : 'border-edge'}`,
        content: color.value === props.value && <Check aria-hidden className="size-5" />,
      }))}
    />
  );
}
