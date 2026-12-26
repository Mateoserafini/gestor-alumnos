import { useState, type ReactNode } from 'react';
import { createMemoryRouter, type InitialEntry } from 'react-router';
import { RouterProvider } from 'react-router/dom';

/** Router de datos en memoria, como el de la app: la protección de cambios sin guardar lo usa. */
export function TestRouter({
  initialEntries,
  children,
}: {
  initialEntries: InitialEntry[];
  children: ReactNode;
}) {
  const [router] = useState(() =>
    createMemoryRouter([{ path: '*', element: children }], { initialEntries }),
  );
  return <RouterProvider router={router} />;
}
