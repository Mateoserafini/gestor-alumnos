import { COURSE_ICONS } from '../design/courseIcons';
import { RadioTiles } from './RadioTiles';

export function IconPicker(props: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
}) {
  return (
    <RadioTiles
      {...props}
      tiles={COURSE_ICONS.map(({ id, label, Icon }) => ({
        value: id,
        name: label,
        className:
          id === props.value
            ? 'border-2 border-accent bg-accent-soft text-ink'
            : 'border-rule bg-sheet text-ink-2',
        content: <Icon aria-hidden className="size-5" />,
      }))}
    />
  );
}
