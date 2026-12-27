import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { ApiRequestError } from '../../api/client';
import { DeleteDialog } from '../DeleteDialog';

// Todo inventado.
function setup({
  expected = 'Benítez',
  onDelete = vi.fn(async () => {}),
  ready = true,
}: { expected?: string; onDelete?: () => Promise<void>; ready?: boolean } = {}) {
  const onCancel = vi.fn();
  function Screen() {
    const [open, setOpen] = useState(false);
    return (
      <>
        <button type="button" onClick={() => setOpen(true)}>
          Abrir
        </button>
        {open && (
          <DeleteDialog
            title="¿Eliminar para siempre a Benítez, Bruno?"
            what="el apellido"
            expected={expected}
            ready={ready}
            onDelete={onDelete}
            onCancel={() => {
              onCancel();
              setOpen(false);
            }}
          >
            <p>Se borran sus notas.</p>
          </DeleteDialog>
        )}
      </>
    );
  }
  const user = userEvent.setup();
  render(<Screen />);
  const open = () => user.click(screen.getByRole('button', { name: 'Abrir' }));
  return { user, open, onDelete, onCancel };
}

const dialog = () => screen.queryByRole('dialog', { name: '¿Eliminar para siempre a Benítez, Bruno?' });
const field = () => screen.getByRole('textbox');
const confirm = () => screen.getByRole('button', { name: 'Eliminar para siempre' });
const type = (value: string) => fireEvent.change(field(), { target: { value } });

describe('DeleteDialog', () => {
  it('dice qué se pierde y qué escribir, y empieza en el campo con el botón apagado', async () => {
    const { open } = setup();
    await open();
    expect(dialog()).toHaveAccessibleDescription('Se borran sus notas. No se puede deshacer.');
    expect(field()).toHaveAccessibleName('Para confirmar, escribí el apellido: Benítez');
    expect(field()).toHaveValue('');
    expect(field()).toHaveFocus();
    expect(confirm()).toBeDisabled();
  });

  it.each(['', '  ', 'Benítes', 'Benít', 'Benítez, Bruno', 'Ben ítez'])(
    'con %j no se puede, ni con Enter',
    async (typed) => {
      const { user, open, onDelete } = setup();
      await open();
      type(typed);
      expect(confirm()).toBeDisabled();
      await user.type(field(), '{Enter}{Enter}');
      await user.click(confirm());
      expect(onDelete).not.toHaveBeenCalled();
      expect(dialog()).toBeInTheDocument();
    },
  );

  it.each(['Benítez', 'benitez', 'BENÍTEZ', '  Benitez  '])(
    'con %j sí: sin mirar mayúsculas, tildes ni espacios de los costados',
    async (typed) => {
      const { user, open, onDelete } = setup();
      await open();
      type(typed);
      expect(confirm()).toBeEnabled();
      await user.click(confirm());
      expect(onDelete).toHaveBeenCalledTimes(1);
    },
  );

  it('la ñ no es una tilde', async () => {
    const { open } = setup({ expected: 'Muñoz' });
    await open();
    type('Munoz');
    expect(confirm()).toBeDisabled();
    type('muñoz');
    expect(confirm()).toBeEnabled();
  });

  it.each([
    ['3º B', '3° B'],
    ['3° B', '3º B'],
  ])('el ordinal º y el signo ° valen lo mismo: %s se confirma con %s', async (expected, typed) => {
    const { open } = setup({ expected });
    await open();
    type(typed);
    expect(confirm()).toBeEnabled();
    type(typed.replace('3', '4'));
    expect(confirm()).toBeDisabled();
  });

  it('con el texto correcto, Enter confirma una sola vez', async () => {
    const onDelete = vi.fn(() => new Promise<void>(() => {}));
    const { user, open } = setup({ onDelete });
    await open();
    await user.type(field(), 'benitez{Enter}{Enter}');
    expect(onDelete).toHaveBeenCalledTimes(1);
  });

  it('si todavía no se sabe qué se pierde, no se puede', async () => {
    const { open } = setup({ ready: false });
    await open();
    type('Benítez');
    expect(confirm()).toBeDisabled();
  });

  it.each([
    ['Cancelar', () => fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }))],
    // Esc en un <dialog> modal llega como evento "cancel".
    ['Esc', () => fireEvent(dialog()!, new Event('cancel', { cancelable: true }))],
    ['un clic afuera', () => fireEvent.click(dialog()!)],
  ])('%s cancela, devuelve el foco y al reabrir está vacío', async (_way, cancel) => {
    const { open, onCancel, onDelete } = setup();
    await open();
    type('Benítez');
    act(() => void cancel());
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(dialog()).toBeNull();
    expect(screen.getByRole('button', { name: 'Abrir' })).toHaveFocus();
    await open();
    expect(field()).toHaveValue('');
    expect(onDelete).not.toHaveBeenCalled();
  });

  it('un clic adentro no cancela', async () => {
    const { user, open, onCancel } = setup();
    await open();
    await user.click(screen.getByText('Se borran sus notas.'));
    expect(onCancel).not.toHaveBeenCalled();
  });

  it('mientras elimina no se cancela; si falla lo dice y conserva lo escrito', async () => {
    let fail!: (error: unknown) => void;
    const onDelete = vi.fn(() => new Promise<void>((_resolve, reject) => (fail = reject)));
    const { user, open, onCancel } = setup({ onDelete });
    await open();
    type('Benítez');
    await user.click(confirm());
    expect(confirm()).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Cancelar' })).toBeDisabled();
    fireEvent(dialog()!, new Event('cancel', { cancelable: true }));
    fireEvent.click(dialog()!);
    expect(onCancel).not.toHaveBeenCalled();

    await act(async () =>
      fail(new ApiRequestError(503, 'UNAVAILABLE', 'El servidor no responde.')),
    );
    expect(screen.getByRole('alert')).toHaveTextContent('El servidor no responde.');
    expect(field()).toHaveValue('Benítez');
    expect(confirm()).toBeEnabled();
  });
});
