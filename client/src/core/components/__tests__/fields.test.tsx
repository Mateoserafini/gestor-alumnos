import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { Button } from '../Button';
import { PasswordField } from '../PasswordField';
import { SelectField } from '../SelectField';
import { TextField } from '../TextField';

describe('campos de formulario', () => {
  it('TextField une rótulo, ayuda y error', () => {
    render(
      <TextField label="Email" description="El que usás siempre." error="Falta la arroba." />,
    );
    const input = screen.getByRole('textbox', { name: 'Email' });
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(input).toHaveAccessibleDescription('El que usás siempre. Falta la arroba.');
  });

  it('TextField sin error no se marca como inválido', () => {
    render(<TextField label="Colegio" />);
    const input = screen.getByRole('textbox', { name: 'Colegio' });
    expect(input).not.toHaveAttribute('aria-invalid');
    expect(input).not.toHaveAttribute('aria-describedby');
  });

  it('PasswordField muestra y oculta la contraseña y conserva el error', async () => {
    const user = userEvent.setup();
    render(<PasswordField label="Contraseña" error="Es muy corta." />);
    const input = screen.getByLabelText('Contraseña');
    expect(input).toHaveAttribute('type', 'password');
    expect(input).toHaveAccessibleDescription('Es muy corta.');
    const toggle = screen.getByRole('button', { name: 'Mostrar contraseña' });
    await user.click(toggle);
    expect(input).toHaveAttribute('type', 'text');
    expect(toggle).toHaveAttribute('aria-pressed', 'true');
  });

  it('SelectField une rótulo y error', () => {
    render(
      <SelectField label="Turno" error="Elegí un turno.">
        <option value="">Sin turno</option>
      </SelectField>,
    );
    const select = screen.getByRole('combobox', { name: 'Turno' });
    expect(select).toHaveAttribute('aria-invalid', 'true');
    expect(select).toHaveAccessibleDescription('Elegí un turno.');
  });

  it('Button cargando queda ocupado y no se puede volver a tocar', () => {
    render(<Button loading>Guardar</Button>);
    const button = screen.getByRole('button', { name: 'Guardar' });
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute('aria-busy', 'true');
    expect(button).toHaveAttribute('type', 'button');
  });
});
