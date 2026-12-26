import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { NumberStepper } from '../NumberStepper';

function Demo({
  initial,
  onChange = () => {},
}: {
  initial: number;
  onChange?: (n: number) => void;
}) {
  const [value, setValue] = useState(initial);
  return (
    <>
      <NumberStepper
        label="Núcleos"
        min={1}
        max={20}
        value={value}
        onChange={(next) => {
          setValue(next);
          onChange(next);
        }}
      />
      <button>afuera</button>
    </>
  );
}

const field = () => screen.getByRole('spinbutton', { name: 'Núcleos' });
const less = () => screen.getByRole('button', { name: 'Restar uno a Núcleos' });
const more = () => screen.getByRole('button', { name: 'Sumar uno a Núcleos' });

describe('NumberStepper', () => {
  it('suma y resta de a uno', async () => {
    const user = userEvent.setup();
    render(<Demo initial={8} />);
    await user.click(more());
    expect(field()).toHaveValue(9);
    await user.click(less());
    await user.click(less());
    expect(field()).toHaveValue(7);
  });

  it('no pasa del mínimo ni del máximo', () => {
    const { unmount } = render(<Demo initial={1} />);
    expect(less()).toBeDisabled();
    expect(more()).toBeEnabled();
    unmount();
    render(<Demo initial={20} />);
    expect(more()).toBeDisabled();
    expect(less()).toBeEnabled();
  });

  it('ajusta al rango un número escrito fuera de él', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Demo initial={8} onChange={onChange} />);
    await user.clear(field());
    await user.type(field(), '35');
    await user.tab();
    expect(field()).toHaveValue(20);
    expect(onChange).toHaveBeenLastCalledWith(20);
    await user.clear(field());
    await user.type(field(), '0');
    await user.click(screen.getByRole('button', { name: 'afuera' }));
    expect(field()).toHaveValue(1);
  });

  it('si queda vacío vuelve al valor anterior', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Demo initial={8} onChange={onChange} />);
    await user.clear(field());
    await user.tab();
    expect(field()).toHaveValue(8);
    expect(onChange).not.toHaveBeenCalled();
  });
});

describe('NumberStepper en un formulario', () => {
  it('Enter con un número fuera de rango lo ajusta y no envía lo que no se ve', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn((event: { preventDefault: () => void }) => event.preventDefault());
    render(
      <form onSubmit={onSubmit}>
        <Demo initial={8} />
        <button type="submit">Guardar</button>
      </form>,
    );
    await user.clear(field());
    await user.type(field(), '30{Enter}');
    expect(onSubmit).not.toHaveBeenCalled();
    expect(field()).toHaveValue(20);
    await user.type(field(), '{Enter}');
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });
});
