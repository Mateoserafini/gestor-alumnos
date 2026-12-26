import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { ConfirmDialog } from '../ConfirmDialog';
import { SidePanel } from '../SidePanel';

const props = { title: '¿Archivar el curso?', description: 'Lo podés recuperar.' };

describe('ConfirmDialog', () => {
  it('cerrado no se muestra', () => {
    render(
      <ConfirmDialog
        {...props}
        open={false}
        confirmLabel="Archivar"
        onConfirm={() => {}}
        onCancel={() => {}}
      />,
    );
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('abierto enfoca Cancelar y avisa la decisión', async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    render(
      <ConfirmDialog
        {...props}
        open
        confirmLabel="Archivar"
        onConfirm={onConfirm}
        onCancel={onCancel}
      />,
    );
    const dialog = screen.getByRole('dialog', { name: '¿Archivar el curso?' });
    expect(dialog).toHaveAccessibleDescription('Lo podés recuperar.');
    expect(screen.getByRole('button', { name: 'Cancelar' })).toHaveFocus();
    await user.click(screen.getByRole('button', { name: 'Archivar' }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onCancel).not.toHaveBeenCalled();
    // Esc en un <dialog> modal llega como evento "cancel".
    fireEvent(dialog, new Event('cancel', { cancelable: true }));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it('al cerrar, el foco vuelve adonde estaba', async () => {
    function Screen() {
      const [open, setOpen] = useState(false);
      return (
        <>
          <button type="button" onClick={() => setOpen(true)}>
            Abrir
          </button>
          <ConfirmDialog
            {...props}
            open={open}
            confirmLabel="Archivar"
            onConfirm={() => setOpen(false)}
            onCancel={() => setOpen(false)}
          />
        </>
      );
    }
    const user = userEvent.setup();
    render(<Screen />);
    await user.click(screen.getByRole('button', { name: 'Abrir' }));
    await user.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(screen.getByRole('button', { name: 'Abrir' })).toHaveFocus();
  });

  it('Esc dentro del diálogo no cierra el panel de atrás', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(
      <SidePanel title="Alumno" onClose={onClose}>
        <ConfirmDialog
          {...props}
          open
          confirmLabel="Archivar"
          onConfirm={() => {}}
          onCancel={() => {}}
        />
      </SidePanel>,
    );
    await user.keyboard('{Escape}');
    expect(onClose).not.toHaveBeenCalled();
  });
});
