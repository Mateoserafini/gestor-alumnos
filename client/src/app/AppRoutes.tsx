import { lazy, Suspense } from 'react';
import { Route, Routes } from 'react-router';
import { GuestOnly, RequireAuth } from '../features/auth/guards';
import { LoginPage } from '../features/auth/LoginPage';
import { RegisterPage } from '../features/auth/RegisterPage';
import { ArchivedPage } from '../features/courses/ArchivedPage';
import { CoursePage } from '../features/courses/CoursePage';
import { GradeSaves } from '../features/students/gradeSaves';
import { HomePage } from './HomePage';

// Solo en desarrollo: en el build de producción este import desaparece.
const DesignPage = import.meta.env.DEV ? lazy(() => import('../dev/DesignPage')) : null;

export function AppRoutes() {
  return (
    <Routes>
      <Route element={<GuestOnly />}>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
      </Route>
      {/* Las pantallas privadas van acá adentro: ya salen con encabezado y menú. */}
      <Route element={<RequireAuth />}>
        {/* Las notas por guardar sobreviven al cambiar de pantalla. */}
        <Route element={<GradeSaves />}>
          <Route path="/" element={<HomePage />} />
          <Route path="/archived" element={<ArchivedPage />} />
          <Route path="/courses/:courseId" element={<CoursePage />}>
            {/* La misma pantalla, con el panel del alumno abierto. */}
            <Route path="students/:studentId" element={null} />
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
