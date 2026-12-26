# Especificación técnica — Gestora de Alumnos

Cómo está construido lo descripto en [`intent.md`](./intent.md), y qué falta construir: stack, datos, API, seguridad, pruebas y despliegue.

> **Estado:** fases 0 a 4 implementadas **en local**; nada publicado ([`roadmap.md`](./roadmap.md)).
> **Marcas:** **Hecho** = está en el código · **Fase N** = falta. Aparte: **Confirmado** = lo dijiste vos; el resto es **Propuesto**, aunque ya esté hecho. **Por definir (Pn)** remite a `intent.md`.

## 1. Stack

**Confirmado:** la misma base de Utilities Modular Hub (Vite + Express + Drizzle).

| Capa | Tecnología | En el código |
| :--- | :--- | :--- |
| Repositorio | Monorepo con pnpm (`client/`, `server/`, `shared/`, `e2e/`); Node 26 | Hecho |
| Frontend | React 19, Vite, Tailwind CSS, TypeScript `strict`, TanStack Query | Hecho |
| Backend | Express 5, sin estado en memoria ni cron propios | Hecho |
| Base de datos | PostgreSQL: Docker en local, **Neon** en producción | Local hecho · Neon fase 5 |
| Acceso a datos | Drizzle ORM con migraciones versionadas | Hecho |
| Validación | Zod en todo lo que entra y sale (Confirmado) | Hecho |
| Sesión | JWT con cookie `httpOnly` | Hecho |
| Google OAuth y Resend | Ingreso con Google y mails | Fase 5 |
| Pruebas | Vitest y Playwright | Hecho |
| Hosting | Vercel, subdominio propio | Fase 5 |
| App instalable | PWA | Fase 6 |

Turborepo no se adoptó: con tres paquetes no hace falta.

## 2. Estructura del monorepo

```text
client/   app/ · core/ (cliente HTTP, componentes, diseño, navegación) · features/ (auth, courses, students)
server/   config/ · core/ (errores, endpoint, middlewares) · modules/ (auth, me, courses, students, grades, health) · db/
shared/   esquemas Zod de entrada y respuesta, y cálculo de la nota final
e2e/      pruebas Playwright
```

Código e identificadores en inglés; textos de la interfaz y documentación en español.

## 3. Modelo de datos

Claves `UUID` generadas por la base; fechas en `TIMESTAMPTZ`. Borrar una fila borra en cascada lo que cuelga de ella.

### 3.1. Cuentas

| Tabla | Columnas principales | En el código |
| :--- | :--- | :--- |
| `users` | `email` (único, en minúsculas), `password_hash`, `google_id`, `name`, `email_verified` (hoy siempre `false`), `theme` (`light` \| `dark`), `accent_color` (nulo: el de la app) | Hecho |
| `refresh_tokens` | `user_id`, `token_hash`, `family_id`, `expires_at`, `revoked_at` | Hecho |
| `rate_limits` | `key`, `hits`, `reset_at` | Hecho |
| `email_verification_tokens` | hash del token, vence en 1 hora, un solo uso | Fase 5 |
| `password_reset_tokens` | hash del token, vence en 30 minutos, un solo uso | Fase 5 |

### 3.2. Cursos, alumnos y notas (Hecho)

| `courses` | Regla |
| :--- | :--- |
| `user_id` | La profesora dueña |
| `school` | Obligatorio, hasta 120 |
| `subject` | Opcional, hasta 80 |
| `grade_division` | Obligatorio, hasta 60 (ej. "3° B") |
| `school_year` | Entero entre 2000 y 2100 |
| `shift` | Opcional: `morning`, `afternoon`, `evening`, `night` (mañana, tarde, vespertino, noche) |
| `color` | `#RRGGBB` |
| `icon` | Clave en kebab-case, hasta 40; el catálogo vive en el client |
| `position` | Orden de la carpeta en el panel |
| `nucleus_count` | 1 a 20, por defecto 8 |
| `passing_score` | 1 a 10, por defecto 7 |
| `archived_at` | Con valor, está archivado |

Datos del curso, personalización y valores por defecto: **Confirmados**. Qué es obligatorio: Propuesto. Fin del ciclo lectivo: **Por definir (P7)**.

| `students` | Regla |
| :--- | :--- |
| `id` | Autogenerado; **nunca se muestra** (Confirmado) |
| `course_id` | El dueño se deduce del curso |
| `first_name`, `last_name` | Obligatorios, hasta 80 (Confirmado) |
| `archived_at` | Con valor, está archivado |

No se guarda nada más del alumno.

| `grades` | Regla |
| :--- | :--- |
| Clave única | `student_id` + `nucleus` + `attempt` |
| `attempt` | `exam`, `makeup_1`, `makeup_2` (Confirmado) |
| `score` / `absent` | O nota entera de 1 a 10, o ausente (Confirmado) |

Un casillero vacío no tiene fila. Los intentos se cargan **en cualquier orden**.

### 3.3. Reglas de cálculo (Hecho)

- **Final del núcleo = la mayor nota cargada** (Confirmado). Se calcula al leer; nunca se guarda.
- "Ausente" y vacío no valen cero: se ignoran.
- Sin nada cargado, "sin nota"; si todo lo cargado es ausente, "Ausente".
- Aprobado con final ≥ `passing_score` del curso (Confirmado). Cambiar ese valor vuelve a evaluar lo cargado.
- Los recuperatorios siguen disponibles después de aprobar (Confirmado).
- No hay nota general del alumno (Confirmado).
- Bajar `nucleus_count` con notas o ausentes en los núcleos que se quitan: **409**, no cambia nada (Confirmado). Cuentan también los alumnos archivados.

### 3.4. Orden y archivo (Hecho)

| Tema | Regla |
| :--- | :--- |
| Archivar | Borrar un curso o alumno lo archiva y se puede recuperar (Confirmado). Repetirlo no cambia nada |
| Alcance | Archivar un curso no toca sus alumnos ni notas |
| Solo lectura | Lo archivado no se modifica: **409** (**Propuesto**, sin tu confirmación) |
| Orden de cursos | Uno nuevo o restaurado va al final. Guardar el orden exige todos los cursos activos, una vez cada uno |
| Orden de alumnos | Apellido y nombre con orden en español (ignora mayúsculas y tildes; ñ después de n). Entre homónimos, el cargado antes |
| Borrado definitivo | No hay. Se decide antes de cargar alumnos reales |

## 4. API

Base `/api/v1`, JSON. Públicas: `/health` y `/auth/*`. El resto exige sesión; exigir email verificado es **fase 5**.

### 4.1. Rutas y errores

| Método y ruta (Hecho) | Para qué | Errores propios |
| :--- | :--- | :--- |
| `GET /health` | Estado de la API y la base | `503` sin base |
| `POST /auth/register` (201) | Crear cuenta | `409 EMAIL_TAKEN` |
| `POST /auth/login` | Entrar | `401 INVALID_CREDENTIALS` |
| `POST /auth/refresh` | Renovar la sesión | `401 INVALID_SESSION` |
| `POST /auth/logout` (204) | Salir | — |
| `GET /me` · `PATCH /me` | Perfil, tema y color principal | `401` si la cuenta ya no existe |
| `GET /courses` | `?school=`, `?schoolYear=`, `?archived=true` | — |
| `POST /courses` (201) | Crear | — |
| `GET /courses/:courseId` · `PATCH` | Ver y editar | `409 COURSE_ARCHIVED`, `409 NUCLEI_IN_USE` (solo `PATCH`) |
| `POST /courses/:courseId/archive` · `/restore` | Archivar y recuperar | — |
| `PUT /courses/order` | Orden de las carpetas | `400 INVALID_COURSE_ORDER` |
| `GET /courses/:courseId/students` | Lista con notas; `?archived=true` | — |
| `POST /courses/:courseId/students` (201) | Cargar un alumno | `409 COURSE_ARCHIVED` |
| `GET /students/:studentId` | Ver con sus notas | — |
| `PATCH /students/:studentId` | Editar el nombre | `409 COURSE_ARCHIVED`, `409 STUDENT_ARCHIVED` |
| `POST /students/:studentId/archive` · `/restore` | Archivar y recuperar | `409 COURSE_ARCHIVED` |
| `PUT /students/:studentId/grades/:nucleus/:attempt` | `{ score }` o `{ absent: true }` | `400 INVALID_NUCLEUS`, `400 INVALID_ATTEMPT`, `409` de archivado |
| `DELETE /students/:studentId/grades/:nucleus/:attempt` | Vaciar el casillero | Los mismos que `PUT` |

**Fase 5:** `/auth/google`, `/auth/verify-email`, `/auth/resend-verification`, `/auth/forgot-password`, `/auth/reset-password`.

| Errores comunes | Cuándo |
| :--- | :--- |
| `400 VALIDATION_ERROR` · `400 INVALID_JSON` | Dato o JSON mal formado |
| `401 UNAUTHORIZED` | Falta el access token o venció |
| `403 FORBIDDEN_ORIGIN` | `Origin` que no está en la lista |
| `404 NOT_FOUND` | Ruta o recurso inexistente |
| `413 PAYLOAD_TOO_LARGE` · `415 UNSUPPORTED_MEDIA_TYPE` | Más de 100 kB · no es JSON |
| `429 RATE_LIMITED` | Límite alcanzado (§5.3) |
| `500 INTERNAL_ERROR` | Error del server, sin detalles |

### 4.2. Forma de las respuestas (Hecho)

Éxito: `{ data }`. Error: `{ error: { code, message, details } }`.

| `data` | Contenido |
| :--- | :--- |
| `{ user, accessToken }` (register, login, refresh) | `user`: `id`, `email`, `name`, `theme`, `accentColor` |
| `{ user }` | `/me` |
| `{ course }` · `{ courses }` | `id`, `school`, `subject`, `gradeDivision`, `schoolYear`, `shift`, `color`, `icon`, `nucleusCount`, `passingScore`, `archivedAt`, `studentCount` |
| `{ student }` · `{ students }` | `id`, `courseId`, `firstName`, `lastName`, `archivedAt`, `nuclei` |
| `{ nucleus }` (notas; y cada `nuclei`) | `nucleus`, `attempts` (cada intento: `{ score, absent }` o `null`), `final` (`status`: `none`, `absent`, `passed`, `failed`; `score` en los dos últimos) |

**Aislamiento (Confirmado):** cada profesora ve solo lo suyo. El `userId` sale solo del token. Un recurso ajeno, inexistente o con id mal formado responde **el mismo 404**. Compartir cursos: **Por definir (P9)**.

### 4.3. Rutas del cliente

| Ruta | Pantalla |
| :--- | :--- |
| `/login`, `/register` | Ingreso y registro (Hecho) |
| `/` | Carpetas de cursos y "Crear curso" (Hecho) · arrastrar y filtrar (fase 6) |
| `/archived` | Cursos archivados (Hecho) |
| `/courses/:courseId` | Lista de alumnos y archivados (Hecho) |
| `/courses/:courseId/students/:studentId` | La misma pantalla con el panel del alumno; en mobile, pantalla completa (Hecho) |
| `/_diseno` | Muestrario, solo en desarrollo (Hecho) |
| `/verify-email`, `/forgot-password`, `/reset-password` | Fase 5 |
| `/settings` | Tema y color (fase 6) |

### 4.4. Sesión en el cliente (Hecho)

- El access token vive solo en memoria; en `localStorage` queda solo el tema.
- Ante un `401 UNAUTHORIZED` renueva (un único pedido compartido) y reintenta una vez.
- Solo `INVALID_SESSION` cierra la sesión. Con `429`, `5xx` o sin red al abrir, ofrece reintentar.
- Salir se avisa a las otras pestañas; salir o cambiar de cuenta borra los datos en memoria.
- Si la sesión vence, `/login` lo explica y avisa si quedó algo sin guardar. Si se cerró desde otra pestaña, muestra un aviso solo cuando quedó algo sin guardar.
- Las respuestas se validan con los mismos esquemas de `shared/`.
- Las lecturas se reintentan 2 veces ante red o `5xx`, y se releen al volver a la ventana. Las escrituras nunca se reintentan solas.

### 4.5. Guardado de notas y teclado (Hecho)

- Cada casillero se guarda solo; la final es la que devuelve el server.
- Un 1 escrito espera 1 segundo por un 0 (para el 10); al salir del casillero se guarda.
- Un 0 más lento también vale 10, aunque el 1 ya se haya guardado: solo sobre el 1 recién escrito en ese casillero, sin salir ni tocar otra tecla. Sobre un 1 que ya estaba, no hace nada.
- Av Pág y Re Pág cambian de alumno en el acto y dejan el foco en el mismo casillero: lo que se teclea enseguida ya es del alumno nuevo.
- Con un nombre sin guardar, preguntan antes; con ese aviso abierto, las teclas se descartan a propósito.
- Si la sesión termina, lo que esperaba no se manda (§4.4).
- Por alumno y núcleo va un pedido a la vez: gana el último valor.
- Estados: esperando, guardando, guardado, falló (Reintentar o Descartar).
- Lo no guardado sobrevive al cambiar de pantalla y se avisa antes de perderlo.
- El nombre del alumno se guarda con "Guardar".

| Tecla | Hace |
| :--- | :--- |
| `1` a `9`, y `1` `0` | Carga la nota |
| `A` | Ausente |
| Suprimir o Retroceso | Vacía |
| Flechas · Enter / Shift+Enter · Tab | Mueve · baja / sube · sigue al costado |
| Av Pág / Re Pág | Alumno siguiente o anterior, mismo casillero |

## 5. Seguridad

### 5.1. Sesión (Hecho)

| Token | Dura | Dónde vive |
| :--- | :--- | :--- |
| Access (JWT) | 15 min | Memoria de la página; `Authorization: Bearer` |
| Refresh (JWT) | 30 días | Cookie `refresh_token`; en la base solo su hash |

Cookie: `httpOnly`, `SameSite=Lax`, `path=/api/v1/auth` y `Secure` en producción.

| Situación | Qué pasa |
| :--- | :--- |
| Cada ingreso | Abre una familia de tokens |
| Renovar | El token se rota; cada uno tiene **un solo sucesor** |
| Repetirlo dentro de 30 s | Devuelve ese mismo sucesor (si ya se rotó, solo un access token) |
| Reusarlo después | Se trata como robo: cierra **todas** las sesiones |
| Salir | Cierra la familia entera |
| Renovar y salir a la vez | Van de a uno por cuenta |

El access token no se revoca: sigue sirviendo hasta que vence (15 min como mucho).

### 5.2. Cuentas

- **Contraseñas (Hecho):** `bcryptjs` costo 12; de 8 caracteres a 72 bytes; el hash se lee solo en el login.
- **Login fallido (Hecho):** mismo mensaje y mismo trabajo exista o no el email.
- **Registro (Confirmado):** cualquiera que entre a la página.
- **Fase 5:** sin email verificado no se accede a los datos (`403 EMAIL_NOT_VERIFIED`); recuperar contraseña responde igual exista o no la cuenta y cierra las sesiones; con Google el server verifica firma y audiencia.

### 5.3. Protección de la aplicación (Hecho)

| Tema | Medida |
| :--- | :--- |
| Límite por IP y ruta (`/auth/*`) | 20 cada 15 min; `refresh`, 200 |
| Límite por email | 30 logins fallidos cada 15 min; el email se guarda como HMAC |
| Límite por cuenta | 1500 pedidos privados cada 15 min |
| Cuerpo | Solo JSON (`415`), hasta 100 kB |
| Entrada | Zod en body, query y params; el byte nulo se rechaza |
| Nombres | Sin caracteres de control, invisibles ni de dirección del texto |
| Salida | Toda respuesta pasa por su esquema Zod; lo que no figura no sale |
| Guardas | Una prueba recorre las rutas y ESLint impide saltear `endpoint()`, leer la entrada sin validar o armar SQL |
| Aislamiento | 404 idéntico para lo ajeno, lo inexistente y lo mal formado |
| SQL | Solo consultas parametrizadas con Drizzle |
| Base | Pool de 5; 3 s para conectar, 5 s por consulta |
| Caché | `Cache-Control: no-store` |
| Navegador | `helmet` con CSP `default-src 'none'`, sin marcos |
| Orígenes | Lista fija: CORS y rechazo de `Origin` desconocido |
| Logs | Sin nombres, emails, notas, tokens ni valores de consultas |

**Producción:** el origen propio de la app tiene que estar en `CORS_ALLOWED_ORIGINS`; si no, sus propias escrituras reciben `403`.

**Fase 5:** en los archivos estáticos, CSP, HSTS, `nosniff`, `X-Frame-Options: DENY` y `Referrer-Policy`.

| Variables | Estado |
| :--- | :--- |
| `DATABASE_URL`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `CORS_ALLOWED_ORIGINS`, `PORT` | Hecho. En local hay valores por defecto (no hace falta `.env`); en producción no |
| `GOOGLE_CLIENT_ID`, `RESEND_API_KEY`, `MAIL_FROM`, `APP_URL` | Fase 5 |

### 5.4. Privacidad

- Los alumnos son **menores**: solo nombre, apellido y notas.
- El repositorio es **público**: nunca datos reales en código, pruebas, seeds, capturas ni documentos.

## 6. Entornos y pruebas

| Uso | Base | Puertos (server / client) |
| :--- | :--- | :--- |
| Desarrollo (`pnpm dev`) | `gestor_dev` | 3001 / 5174 |
| Vitest | `gestor_test` | — |
| E2E (`pnpm e2e`) | `gestor_test` | 3101 / 5274, así conviven con `pnpm dev` |
| Producción (fase 5) | Neon (*pooled* para la app, directa para migrar) | — |

Postgres local en Docker (Confirmado), puerto **5434**.

**Datos de prueba (Hecho):** `pnpm db:seed` crea la cuenta demo `demo@gestora.test` / `demo-gestora-2026` con cursos y alumnos inventados. Rehace solo esa cuenta. Se niega en producción o Vercel, y si la base no es `gestor_dev` en `localhost` (o la URL lleva parámetros).

| Nivel | Qué cubre |
| :--- | :--- |
| Unitarias (Vitest) | Nota final, esquemas y componentes |
| Integración (Vitest + Supertest, Postgres real) | Sesión, aislamiento, cursos, alumnos, notas, archivo y protecciones |
| De punta a punta (Playwright, 1440 y 390 px) | Registro, cursos, alumnos, notas, archivo |

`pnpm gate` corre tipos, lint, Vitest y E2E. El workflow `.github/workflows/gate.yml` lo repite en GitHub; todavía no corrió con este código (no hubo push).

## 7. PWA (fase 6)

- Instalable en Windows y en el teléfono (Confirmado), con el nombre **"Gestora de Alumnos"** (Confirmado).
- `vite-plugin-pwa`: el service worker guarda solo la aplicación, **nunca respuestas de la API**.
- Funciona siempre con internet (Confirmado).

## 8. Despliegue (fase 5)

- **Vercel** publica desde `production` (Confirmado); la rama todavía no existe. Flujo en [`CLAUDE.md`](../CLAUDE.md).
- **Base:** Neon (Confirmado), con permiso previo tuyo. Las migraciones se aplican a mano antes de publicar.
- **Dominio:** `gestora-alumnos.matuserafini.com` (Confirmado). El repositorio y la carpeta siguen siendo `gestor-alumnos`.
- **Variables:** en Vercel, nunca en el repositorio.
