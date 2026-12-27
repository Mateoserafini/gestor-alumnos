import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { InstallApp } from '../InstallApp';
import { watchInstall } from '../installPrompt';

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Safari/604.1';
const IPAD = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605.1.15';

const button = () => screen.queryByRole('button', { name: 'Instalar la app' });
const steps = () => screen.queryByRole('list');

function userAgent(value: string, touchPoints = 0) {
  vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(value);
  Object.defineProperty(navigator, 'maxTouchPoints', { value: touchPoints, configurable: true });
}

const standalone = () =>
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query === '(display-mode: standalone)',
  }));

/** Lo que dispara Chromium cuando la app se puede instalar. */
function offerInstall() {
  const event = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
    prompt: vi.fn(async () => {}),
  });
  act(() => void window.dispatchEvent(event));
  return event;
}

let stop: () => void;
beforeEach(() => {
  stop = watchInstall();
});
afterEach(() => {
  // Lo ofrecido queda guardado fuera de React: se descarta entre pruebas.
  act(() => void window.dispatchEvent(new Event('appinstalled')));
  stop();
  Reflect.deleteProperty(navigator, 'maxTouchPoints');
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('InstallApp', () => {
  it('donde no se puede instalar no muestra nada', () => {
    render(<InstallApp />);
    expect(button()).not.toBeInTheDocument();
  });

  it('en Windows y Android abre el aviso del navegador, una vez', async () => {
    render(<InstallApp />);
    const offer = offerInstall();
    expect(offer.defaultPrevented).toBe(true);
    await userEvent.click(button()!);
    expect(offer.prompt).toHaveBeenCalledTimes(1);
    expect(button()).not.toBeInTheDocument();
  });

  it('el aviso que llegó antes de montar el botón no se pierde', () => {
    offerInstall();
    render(<InstallApp />);
    expect(button()).toBeInTheDocument();
  });

  it('al instalarse se esconde', () => {
    render(<InstallApp />);
    offerInstall();
    act(() => void window.dispatchEvent(new Event('appinstalled')));
    expect(button()).not.toBeInTheDocument();
  });

  it.each([
    ['iPhone', IPHONE, 5],
    ['iPad', IPAD, 5],
  ])('en %s muestra los pasos de Safari', async (_name, agent, touchPoints) => {
    userAgent(agent, touchPoints);
    render(<InstallApp />);
    expect(steps()).not.toBeInTheDocument();
    await userEvent.click(button()!);
    expect(steps()).toHaveTextContent('Compartir');
    expect(steps()).toHaveTextContent('Agregar a inicio');
    await userEvent.click(button()!);
    expect(steps()).not.toBeInTheDocument();
  });

  it('en una Mac sin pantalla táctil no muestra pasos', () => {
    userAgent(IPAD);
    render(<InstallApp />);
    expect(button()).not.toBeInTheDocument();
  });

  it('ya instalada no muestra nada', () => {
    standalone();
    userAgent(IPHONE, 5);
    render(<InstallApp />);
    offerInstall();
    expect(button()).not.toBeInTheDocument();
  });

  it('abierta desde el inicio del iPhone no muestra nada', () => {
    userAgent(IPHONE, 5);
    Object.defineProperty(navigator, 'standalone', { value: true, configurable: true });
    render(<InstallApp />);
    expect(button()).not.toBeInTheDocument();
    Reflect.deleteProperty(navigator, 'standalone');
  });
});
