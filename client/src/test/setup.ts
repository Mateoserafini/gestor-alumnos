import '@testing-library/jest-dom/vitest';
import { cleanup, configure } from '@testing-library/react';
import { afterEach } from 'vitest';

// jsdom no implementa <dialog> modal. Como en el navegador, al abrirlo el foco entra y al
// cerrarlo vuelve adonde estaba.
const focusBefore = new WeakMap<HTMLDialogElement, Element | null>();
HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
  focusBefore.set(this, document.activeElement);
  this.open = true;
  this.querySelector<HTMLElement>('button, input, select, textarea, a[href]')?.focus();
};
HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
  if (!this.open) return;
  this.open = false;
  // Adentro de un diálogo cerrado no puede quedar el foco.
  const inside = document.activeElement;
  if (inside instanceof HTMLElement && this.contains(inside)) inside.blur();
  const before = focusBefore.get(this);
  if (before instanceof HTMLElement && before.isConnected) before.focus();
};

// Con la máquina cargada, el segundo por defecto de `findBy` y `waitFor` no siempre alcanza.
configure({ asyncUtilTimeout: 4000 });

afterEach(() => {
  cleanup();
});
