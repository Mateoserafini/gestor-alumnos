import { useSyncExternalStore } from 'react';

/** El aviso de instalación de Chromium (Windows y Android). Safari no lo tiene. */
type InstallOffer = Event & { prompt: () => Promise<unknown> };

let offer: InstallOffer | null = null;
const listeners = new Set<() => void>();

function set(next: InstallOffer | null) {
  offer = next;
  listeners.forEach((listener) => listener());
}

/**
 * El navegador avisa una sola vez y temprano, antes de que haya un botón en pantalla: se escucha
 * desde el arranque y se guarda.
 */
export function watchInstall() {
  const keep = (event: Event) => {
    event.preventDefault();
    set(event as InstallOffer);
  };
  const done = () => set(null);
  window.addEventListener('beforeinstallprompt', keep);
  window.addEventListener('appinstalled', done);
  return () => {
    window.removeEventListener('beforeinstallprompt', keep);
    window.removeEventListener('appinstalled', done);
  };
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

export const useInstallOffer = () => useSyncExternalStore(subscribe, () => offer);

/** Cada aviso sirve una sola vez. */
export async function promptInstall() {
  const current = offer;
  set(null);
  await current?.prompt();
}
