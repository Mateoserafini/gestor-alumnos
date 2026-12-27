import { lazy, Suspense, type ReactNode } from 'react';
import { Route, Routes } from 'react-router';
import { ForgotPasswordPage } from '../features/auth/ForgotPasswordPage';
import { GuestOnly, RequireAuth } from '../features/auth/guards';
import { LoginPage } from '../features/auth/LoginPage';
import { RegisterPage } from '../features/auth/RegisterPage';
import { ResetPasswordPage } from '../features/auth/ResetPasswordPage';
import { VerifyEmailPage } from '../features/auth/VerifyEmailPage';
import { PanelMemory } from '../features/courses/PanelMemory';
import { GradeSaves } from '../features/students/gradeSaves';
import { NotFoundPage } from './NotFoundPage';

// Cada pantalla de cursos se baja al entrar: el paquete inicial queda por debajo de 500 kB.
const HomePage = lazy(() => import('./HomePage').then((page) => ({ default: page.HomePage })));
const ArchivedPage = lazy(() =>
  import('../features/courses/ArchivedPage').then((page) => ({ default: page.ArchivedPage })),
);
const CoursePage = lazy(() =>
  import('../features/courses/CoursePage').then((page) => ({ default: page.CoursePage })),
);
const SettingsPage = lazy(() =>
  import('../features/settings/SettingsPage').then((page) => ({ default: page.SettingsPage })),
);

/** Cada ruta con su `Suspense` y su `key`: se navega enseguida y se ve que está cargando. */
const screen = (key: string, page: ReactNode) => (
  <Suspense
    key={key}
    fallback={
      <p role="status" className="text-muted">
        Cargando…
      </p>
    }
  >
    {page}
  </Suspense>
);

// Solo en desarrollo: en el build de producción este import desaparece.
const DesignPage = import.meta.env.DEV ? lazy(() => import('../dev/DesignPage')) : null;

export function AppRoutes() {
  return (
    <Routes>
      <Route element={<GuestOnly />}>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
      </Route>
      {/* Los links de los mails, y pedir otra contraseña desde ellos, andan con o sin sesión. */}
      <Route path="/forgot-password" element={<ForgotPasswordPage />} />
      <Route path="/verify-email" element={<VerifyEmailPage />} />
      <Route path="/reset-password" element={<ResetPasswordPage />} />
      {/* Las pantallas privadas van acá adentro: ya salen con encabezado y menú. */}
      <Route element={<RequireAuth />}>
        {/* Las notas por guardar sobreviven al cambiar de pantalla. */}
        <Route element={<GradeSaves />}>
          <Route element={<PanelMemory />}>
            <Route path="/" element={screen('home', <HomePage />)} />
            <Route path="/archived" element={screen('archived', <ArchivedPage />)} />
            <Route path="/courses/:courseId" element={screen('course', <CoursePage />)}>
              {/* La misma pantalla, con el panel del alumno abierto. */}
              <Route path="students/:studentId" element={null} />
            </Route>
            <Route path="/settings" element={screen('settings', <SettingsPage />)} />
            <Route path="*" element={<NotFoundPage />} />
          </Route>
        </Route>
      </Route>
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
  );
}
