import { QueryClientProvider } from '@tanstack/react-query';
import { useState } from 'react';
import { createBrowserRouter } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import { createQueryClient } from '../core/api/query';
import { AuthProvider } from '../features/auth/AuthProvider';
import { AppRoutes } from './AppRoutes';
import { OfflineScreen } from './pwa/OfflineScreen';
import { UpdatePrompt } from './pwa/UpdatePrompt';

const queryClient = createQueryClient();

export function App() {
  // Router de datos con una sola ruta: las pantallas siguen en `AppRoutes`, y así se puede frenar
  // el "atrás" del navegador cuando hay cambios sin guardar.
  const [router] = useState(() =>
    createBrowserRouter([
      {
        path: '*',
        element: (
          <AuthProvider>
            <AppRoutes />
          </AuthProvider>
        ),
      },
    ]),
  );
  return (
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
      <UpdatePrompt />
      <OfflineScreen />
    </QueryClientProvider>
  );
}
