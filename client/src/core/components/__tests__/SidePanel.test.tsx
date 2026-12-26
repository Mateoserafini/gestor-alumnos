import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { SidePanel, WithSidePanel } from '../SidePanel';

function Demo({ onClose = () => {} }: { onClose?: () => void }) {
  const [open, setOpen] = useState<string | null>(null);
  const close = () => {
    onClose();
    setOpen(null);
  };
  return (
    <WithSidePanel
      panel={
        open && (
          <SidePanel key={open} title={open} onClose={close}>
            <input aria-label="Nombre" />
          </SidePanel>
        )
      }
    >
      <button onClick={() => setOpen('Acosta, Lucía')}>Acosta</button>
      <button onClick={() => setOpen('Benítez, Tomás')}>Benítez</button>
    </WithSidePanel>
  );
}

describe('SidePanel', () => {
  it('se abre con su título, toma el foco y deja la lista a la vista', async () => {
    const user = userEvent.setup();
    render(<Demo />);
    await user.click(screen.getByRole('button', { name: 'Acosta' }));
    expect(screen.getByRole('dialog', { name: 'Acosta, Lucía' })).toHaveFocus();
    expect(screen.getByRole('button', { name: 'Benítez' })).toBeInTheDocument();
  });

  it('se cierra con Esc y devuelve el foco a quien lo abrió', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(<Demo onClose={onClose} />);
    await user.click(screen.getByRole('button', { name: 'Acosta' }));
    await user.click(screen.getByRole('textbox', { name: 'Nombre' }));
    await user.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Acosta' })).toHaveFocus();
  });

  it('se cierra con el botón Cerrar y devuelve el foco', async () => {
    const user = userEvent.setup();
    render(<Demo />);
    await user.click(screen.getByRole('button', { name: 'Benítez' }));
    await user.click(screen.getByRole('button', { name: 'Cerrar' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Benítez' })).toHaveFocus();
  });

  it('al pasar a otro registro, el foco vuelve al último que lo abrió', async () => {
    const user = userEvent.setup();
    render(<Demo />);
    await user.click(screen.getByRole('button', { name: 'Acosta' }));
    await user.click(screen.getByRole('button', { name: 'Benítez' }));
    expect(screen.getByRole('dialog', { name: 'Benítez, Tomás' })).toHaveFocus();
    await user.keyboard('{Escape}');
    expect(screen.getByRole('button', { name: 'Benítez' })).toHaveFocus();
  });
});

describe('SidePanel con Esc', () => {
  it('consume la tecla: si no, el navegador cierra el diálogo que se abre por ella', () => {
    const onClose = vi.fn();
    render(
      <SidePanel title="Curso" onClose={onClose}>
        <input aria-label="Nombre" />
      </SidePanel>,
    );
    const notPrevented = fireEvent.keyDown(screen.getByLabelText('Nombre'), { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(notPrevented).toBe(false);
  });
});
