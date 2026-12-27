import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { UpdatePrompt } from '../UpdatePrompt';

class FakeWorker extends EventTarget {
  state: ServiceWorkerState = 'installed';
  postMessage = vi.fn();
  become(state: ServiceWorkerState) {
    this.state = state;
    this.dispatchEvent(new Event('statechange'));
  }
}

class FakeRegistration extends EventTarget {
  installing: FakeWorker | null = null;
  active: FakeWorker | null = null;
  waiting: FakeWorker | null = null;
  update = vi.fn(async () => {});
  /** El navegador encontró un `sw.js` distinto y terminó de instalarlo. */
  deploy() {
    const worker = new FakeWorker();
    worker.state = 'installing';
    this.installing = worker;
    this.dispatchEvent(new Event('updatefound'));
    worker.become('installed');
    return worker;
  }
}

const reload = vi.fn();
let registration: FakeRegistration;
let container: EventTarget & { controller: object | null; register: ReturnType<typeof vi.fn> };

async function open() {
  render(<UpdatePrompt />);
  await act(async () => {});
  return userEvent.setup();
}

const notice = () => screen.queryByText('Hay una versión nueva');
const button = () => screen.getByRole('button', { name: 'Actualizar' });
const takeControl = () => act(() => void container.dispatchEvent(new Event('controllerchange')));

beforeEach(() => {
  reload.mockReset();
  registration = new FakeRegistration();
  container = Object.assign(new EventTarget(), {
    controller: {} as object | null,
    register: vi.fn(async () => registration),
  });
  vi.stubEnv('PROD', true);
  vi.stubGlobal('location', { reload });
  Object.defineProperty(navigator, 'serviceWorker', { value: container, configurable: true });
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(navigator, 'serviceWorker');
});

describe('UpdatePrompt', () => {
  it('en desarrollo no registra ningún service worker', async () => {
    vi.stubEnv('PROD', false);
    await open();
    expect(container.register).not.toHaveBeenCalled();
  });

  it('registra /sw.js y sin versión nueva no muestra nada', async () => {
    await open();
    expect(container.register).toHaveBeenCalledWith('/sw.js');
    expect(notice()).not.toBeInTheDocument();
  });

  it('la primera instalación no es una versión nueva', async () => {
    container.controller = null;
    await open();
    act(() => void registration.deploy());
    expect(notice()).not.toBeInTheDocument();
  });

  it('ofrece la versión nueva sin activarla ni recargar', async () => {
    await open();
    let worker!: FakeWorker;
    act(() => void (worker = registration.deploy()));
    expect(notice()).toBeInTheDocument();
    expect(button()).toBeEnabled();
    takeControl();
    expect(worker.postMessage).not.toHaveBeenCalled();
    expect(reload).not.toHaveBeenCalled();
  });

  it('ofrece la que ya estaba esperando al abrir', async () => {
    registration.waiting = new FakeWorker();
    await open();
    expect(notice()).toBeInTheDocument();
  });

  it('Actualizar la activa y recarga cuando toma el control', async () => {
    registration.waiting = new FakeWorker();
    const user = await open();
    await user.click(button());
    expect(registration.waiting.postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' });
    expect(reload).not.toHaveBeenCalled();
    takeControl();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('con algo sin guardar no la activa ni recarga, y lo dice', async () => {
    const unsaved = (event: Event) => event.preventDefault();
    window.addEventListener('beforeunload', unsaved);
    registration.waiting = new FakeWorker();
    const user = await open();
    await user.click(button());
    expect(screen.getByText('Guardá los cambios antes de actualizar.')).toBeInTheDocument();
    expect(registration.waiting.postMessage).not.toHaveBeenCalled();
    takeControl();
    expect(reload).not.toHaveBeenCalled();

    // Ya guardado, el mismo botón actualiza.
    window.removeEventListener('beforeunload', unsaved);
    await user.click(button());
    takeControl();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('si otra pestaña ya la activó, Actualizar solo recarga', async () => {
    registration.waiting = new FakeWorker();
    const user = await open();
    act(() => registration.waiting!.become('activated'));
    takeControl();
    expect(reload).not.toHaveBeenCalled();
    await user.click(button());
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('se puede cerrar el aviso sin actualizar', async () => {
    registration.waiting = new FakeWorker();
    const user = await open();
    await user.click(screen.getByRole('button', { name: 'Cerrar aviso' }));
    expect(notice()).not.toBeInTheDocument();
    expect(registration.waiting.postMessage).not.toHaveBeenCalled();
    expect(reload).not.toHaveBeenCalled();
  });

  it('una página abierta desde la primera instalación se entera de la versión siguiente', async () => {
    container.controller = null;
    const user = await open();
    let first!: FakeWorker;
    act(() => void (first = registration.deploy()));
    registration.active = first;
    act(() => first.become('activated'));
    expect(notice()).not.toBeInTheDocument();

    let next!: FakeWorker;
    act(() => void (next = registration.deploy()));
    expect(notice()).toBeInTheDocument();
    await user.click(button());
    expect(next.postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' });
    expect(reload).not.toHaveBeenCalled();
    // Sin service worker al mando no llega `controllerchange`: alcanza con que se active.
    act(() => next.become('activating'));
    expect(reload).not.toHaveBeenCalled();
    act(() => next.become('activated'));
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('al volver a la app busca otra versión', async () => {
    await open();
    document.dispatchEvent(new Event('visibilitychange'));
    expect(registration.update).toHaveBeenCalledTimes(1);
  });
});
