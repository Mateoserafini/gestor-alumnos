import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { lazy, Suspense } from 'react';
import { BrowserRouter, Route, Routes } from 'react-router';
import { AppShell } from './AppShell';
import { HomePage } from './HomePage';

// Solo en desarrollo: en el build de producción este import desaparece.
const DesignPage = import.meta.env.DEV ? lazy(() => import('../dev/DesignPage')) : null;

const queryClient = new QueryClient();

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <Routes>
          <Route
            path="/"
            element={
              <AppShell>
                <HomePage />
              </AppShell>
            }
          />
          {DesignPage && (
            <Route
              path="/_diseno"
              element={
                <Suspense fallback={null}>
                  <DesignPage />
                </Suspense>
              }
            />
          )}
        </Routes>
      </BrowserRouter>
    </QueryClientProvider>
  );
}
