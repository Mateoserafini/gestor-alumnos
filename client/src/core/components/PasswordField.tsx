import { Eye, EyeOff } from 'lucide-react';
import { useState } from 'react';
import { IconButton } from './IconButton';
import { TextField, type TextFieldProps } from './TextField';

export function PasswordField(props: Omit<TextFieldProps, 'type' | 'trailing'>) {
  const [visible, setVisible] = useState(false);
  return (
    <TextField
      {...props}
      type={visible ? 'text' : 'password'}
      trailing={
        <IconButton
          label="Mostrar contraseña"
          aria-pressed={visible}
          icon={visible ? EyeOff : Eye}
          disabled={props.disabled}
          onClick={() => setVisible((value) => !value)}
        />
      }
    />
  );
}
