import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { OfflineScreen } from '../OfflineScreen';

const connection = (online: boolean) =>
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(online);
/** Como el navegador: cambia `navigator.onLine` y después avisa. */
const announce = (type: 'online' | 'offline') => {
  connection(type === 'online');
  act(() => void window.dispatchEvent(new Event(type)));
};
const screenTitle = () => screen.queryByRole('heading', { name: 'Sin conexión' });

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('OfflineScreen', () => {
  it('con conexión no muestra nada', () => {
    connection(true);
    render(<OfflineScreen />);
    expect(screenTitle()).not.toBeInTheDocument();
  });

  it('al abrir sin conexión dice que hace falta internet y ofrece reintentar', () => {
    connection(false);
    render(<OfflineScreen />);
    expect(screen.getByRole('dialog', { name: 'Sin conexión' })).toHaveTextContent(
      'Gestora de Alumnos necesita internet.',
    );
    expect(screen.getByRole('button', { name: 'Reintentar' })).toHaveFocus();
  });

  it('aparece si se corta y se va sola cuando vuelve, con el foco donde estaba', () => {
    connection(true);
    render(
      <>
        <input aria-label="Nota" />
        <OfflineScreen />
      </>,
    );
    screen.getByLabelText('Nota').focus();
    announce('offline');
    expect(screenTitle()).toBeInTheDocument();
    announce('online');
    expect(screenTitle()).not.toBeInTheDocument();
    expect(screen.getByLabelText('Nota')).toHaveFocus();
  });

  it('Reintentar sin conexión lo dice y queda', async () => {
    connection(false);
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    render(<OfflineScreen />);
    await userEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(screen.getByText('Todavía no hay conexión.')).toBeInTheDocument();
    expect(screenTitle()).toBeInTheDocument();
  });

  it('Reintentar se rinde a los pocos segundos y lo dice', async () => {
    vi.useFakeTimers();
    connection(false);
    // Una red que no contesta nunca: el pedido termina solo si lo cortan.
    vi.stubGlobal(
      'fetch',
      vi.fn(
        (_url: string, { signal }: RequestInit) =>
          new Promise((_resolve, reject) =>
            signal?.addEventListener('abort', () => reject(new DOMException('', 'AbortError'))),
          ),
      ),
    );
    render(<OfflineScreen />);
    const retry = screen.getByRole('button', { name: 'Reintentar' });
    fireEvent.click(retry);
    await act(() => vi.advanceTimersByTimeAsync(3000));
    expect(retry).toBeDisabled();
    expect(screen.queryByText('Todavía no hay conexión.')).not.toBeInTheDocument();
    await act(() => vi.advanceTimersByTimeAsync(7000));
    expect(screen.getByText('Todavía no hay conexión.')).toBeInTheDocument();
    expect(retry).toBeEnabled();
    vi.useRealTimers();
  });

  it('si el navegador la cierra igual sin conexión, se vuelve a abrir', () => {
    connection(false);
    render(<OfflineScreen />);
    const dialog = screen.getByRole<HTMLDialogElement>('dialog', { name: 'Sin conexión' });
    // El segundo "atrás" de Android: cierra sin dejar que la app lo impida.
    act(() => {
      dialog.open = false;
      dialog.dispatchEvent(new Event('close'));
    });
    expect(dialog.open).toBe(true);
  });

  it('Reintentar se cierra si el server contesta', async () => {
    connection(false);
    const fetch = vi.fn().mockResolvedValue(new Response('{}', { status: 503 }));
    vi.stubGlobal('fetch', fetch);
    render(<OfflineScreen />);
    await userEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(fetch).toHaveBeenCalledWith('/api/v1/health', {
      cache: 'no-store',
      signal: expect.any(AbortSignal),
    });
    expect(screenTitle()).not.toBeInTheDocument();
  });
});
