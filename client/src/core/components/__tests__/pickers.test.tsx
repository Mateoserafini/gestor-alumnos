import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { COURSE_COLORS } from '../../design/courseColors';
import { COURSE_ICONS } from '../../design/courseIcons';
import { ColorPicker } from '../ColorPicker';
import { IconPicker } from '../IconPicker';

const [firstColor, secondColor] = COURSE_COLORS;
const [firstIcon, secondIcon] = COURSE_ICONS;

function Color({ onChange }: { onChange: (value: string) => void }) {
  const [value, setValue] = useState<string>(firstColor!.value);
  return (
    <ColorPicker
      label="Color"
      value={value}
      onChange={(next) => {
        setValue(next);
        onChange(next);
      }}
    />
  );
}

function Icon({ onChange }: { onChange: (value: string) => void }) {
  const [value, setValue] = useState<string>(firstIcon!.id);
  return (
    <IconPicker
      label="Ícono"
      value={value}
      onChange={(next) => {
        setValue(next);
        onChange(next);
      }}
    />
  );
}

describe('ColorPicker', () => {
  it('ofrece la paleta por nombre y se recorre con el teclado', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Color onChange={onChange} />);
    expect(screen.getByRole('group', { name: 'Color' })).toBeInTheDocument();
    expect(screen.getAllByRole('radio')).toHaveLength(COURSE_COLORS.length);

    await user.tab();
    expect(screen.getByRole('radio', { name: firstColor!.name })).toHaveFocus();
    await user.keyboard('{ArrowRight}');
    expect(screen.getByRole('radio', { name: secondColor!.name })).toBeChecked();
    expect(screen.getByRole('radio', { name: secondColor!.name })).toHaveFocus();
    expect(onChange).toHaveBeenLastCalledWith(secondColor!.value);
    await user.keyboard('{ArrowLeft}');
    expect(onChange).toHaveBeenLastCalledWith(firstColor!.value);
  });
});

describe('IconPicker', () => {
  it('ofrece los íconos por nombre y se recorre con el teclado', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Icon onChange={onChange} />);
    expect(screen.getByRole('group', { name: 'Ícono' })).toBeInTheDocument();
    expect(screen.getAllByRole('radio')).toHaveLength(COURSE_ICONS.length);

    await user.tab();
    expect(screen.getByRole('radio', { name: firstIcon!.label })).toHaveFocus();
    await user.keyboard('{ArrowRight}');
    expect(screen.getByRole('radio', { name: secondIcon!.label })).toBeChecked();
    expect(onChange).toHaveBeenLastCalledWith(secondIcon!.id);
  });
});
