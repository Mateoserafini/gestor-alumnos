# Especificación técnica — Gestora de Alumnos

Cómo se propone construir lo descripto en [`intent.md`](./intent.md): stack, datos, rutas, seguridad, pruebas y despliegue.

> **Estado:** diseño propuesto, **nada implementado**. Todo lo de este documento es **Propuesto** salvo lo marcado **Confirmado**. **Por definir (Pn)** remite a las preguntas abiertas de `intent.md`.

## 1. Stack

**Confirmado:** la misma base de tu proyecto anterior, Utilities Modular Hub (Vite + Express + Drizzle).

| Capa | Tecnología | Estado |
| :--- | :--- | :--- |
| Repositorio | Monorepo | Confirmado |
| Workspaces | pnpm (`client/`, `server/`, `shared/`); Node 26 | Confirmado |
| Frontend | React 19 + Tailwind CSS + TypeScript `strict` | Confirmado |
| Build del frontend | Vite | Confirmado |
| Backend | Express 5, una función stateless en Vercel (sin estado en memoria ni cron propios) | Confirmado |
| Base de datos | SQL en **Neon** (PostgreSQL) | Confirmado |
| Acceso a datos | Drizzle ORM + migraciones versionadas | Confirmado |
| Validación | Zod en todos los bordes | Confirmado |
| Autenticación | JWT con cookie `httpOnly`; Google OAuth | Confirmado |
| Email | Resend | Confirmado |
| Pruebas | Docker para la base local; Vitest + Playwright | Confirmado |
| Hosting | Vercel, subdominio propio | Confirmado |
| App instalable | PWA | Confirmado |

Turborepo es opcional: con tres paquetes todavía no hace falta.

## 2. Estructura del monorepo

```text
client/   app/ (router, providers, layout) · core/ (cliente HTTP, componentes) · features/ (auth, courses, students, grades)
server/   config/ (env validado) · core/ (errores, middlewares) · modules/ (auth, me, courses, students, grades) · db/ (schema, migraciones)
shared/   esquemas Zod, tipos de la API y cálculo de la nota final (usado por client y server)
e2e/      pruebas Playwright
```

Cada módulo del server separa rutas, controlador, servicio y repositorio. Código e identificadores en inglés; textos de la interfaz y documentación en español.

## 3. Modelo de datos

Claves `UUID` generadas por la base (`gen_random_uuid()`); fechas `created_at` / `updated_at` en `TIMESTAMPTZ`.

### 3.1. Cuentas

| Tabla | Columnas principales |
| :--- | :--- |
| `users` | `id`, `email` (único, en minúsculas), `password_hash` (nulo si solo usa Google), `google_id` (único, nulo), `name`, `email_verified`, `theme` (`light` \| `dark`), `accent_color` (color principal, `#RRGGBB`) |
| `refresh_tokens` | `user_id`, `token_hash`, `expires_at`, `revoked_at` |
| `email_verification_tokens` | `user_id`, `token_hash`, `expires_at` (1 hora, un solo uso) |
| `password_reset_tokens` | `user_id`, `token_hash`, `expires_at` (30 minutos, un solo uso) |
| `rate_limits` | `key`, `hits`, `reset_at` (en la base porque el backend no guarda nada en memoria) |

### 3.2. Cursos, alumnos y notas

#### `courses`

| Columna | Tipo / regla |
| :--- | :--- |
| `id` | `UUID` PK |
| `user_id` | FK → `users`, borrado en cascada: la profesora dueña |
| `school` | `VARCHAR(120)` obligatorio (colegio) |
| `subject` | `VARCHAR(80)` opcional (materia) |
| `grade_division` | `VARCHAR(60)` obligatorio (año y división, ej. "3° B") |
| `school_year` | `SMALLINT` obligatorio (ciclo lectivo, ej. 2027) |
| `shift` | Opcional (turno). Lista propuesta: mañana, tarde, vespertino, noche |
| `color` | `CHAR(7)` `#RRGGBB` (color de la card) |
| `icon` | `VARCHAR(40)`: clave de un catálogo fijo de íconos |
| `position` | `INTEGER`: orden de la card en el panel (arrastrando) |
| `nucleus_count` | `SMALLINT NOT NULL DEFAULT 8`; entre 1 y 20 (límite propuesto) |
| `passing_score` | `SMALLINT NOT NULL DEFAULT 7`, `CHECK` entre 1 y 10 (nota de aprobación del curso) |
| `archived_at` | `TIMESTAMPTZ` nulo; con valor, el curso está archivado |

Los datos del curso, lo personalizable y los valores por defecto (8 y 7, ambos configurables) están **Confirmados**. Qué campos son obligatorios no se preguntó: es Propuesto. Fin del ciclo lectivo: **Por definir (P7)**; mientras tanto, se archiva el curso y se crea otro.

#### `students`

| Columna | Tipo / regla |
| :--- | :--- |
| `id` | `UUID` PK autogenerado; **nunca se muestra** (Confirmado) |
| `course_id` | FK → `courses`, borrado en cascada |
| `first_name` | `VARCHAR(80)` obligatorio (nombre, Confirmado) |
| `last_name` | `VARCHAR(80)` obligatorio (apellido, Confirmado) |
| `archived_at` | `TIMESTAMPTZ` nulo; con valor, el alumno está archivado |

No se guardan más datos del alumno (sin DNI, fecha de nacimiento ni contacto). El dueño se deduce del curso: no se repite `user_id`.

#### `grades`

Una fila por **alumno + núcleo + intento**.

| Columna | Tipo / regla |
| :--- | :--- |
| `student_id` | FK → `students`, borrado en cascada |
| `nucleus` | `SMALLINT` ≥ 1; el server valida que no supere el `nucleus_count` del curso |
| `attempt` | `exam` (evaluación), `makeup_1` (recuperatorio 1) o `makeup_2` (recuperatorio 2) (Confirmado) |
| `score` | `SMALLINT` nulo, entre 1 y 10 (Confirmado: enteros de 1 a 10) |
| `absent` | `BOOLEAN NOT NULL DEFAULT false` ("Ausente") |
| *Restricción* | `UNIQUE(student_id, nucleus, attempt)` |
| *Restricción* | `CHECK`: o es ausente y sin nota, o no es ausente y tiene nota |

### 3.3. Reglas de cálculo

- **Nota final del núcleo = la mayor de las notas cargadas** (Confirmado). Se calcula al leer y **nunca se guarda**.
- "Ausente" y vacío se ignoran: ninguno vale cero. Un casillero vacío no tiene fila.
- Sin nada cargado no hay nota final; si todo lo cargado es ausente, tampoco, y se muestra "Ausente".
- **Aprobado con nota final ≥ `passing_score` del curso**: 7 por defecto, configurable por curso (Confirmado). Como el resultado no se guarda, cambiar ese valor vuelve a evaluar lo ya cargado.
- Los recuperatorios siguen disponibles después de aprobar (Confirmado). Como vale la mejor nota, nunca bajan la final.
- No hay nota general del alumno (Confirmado).
- Vaciar un casillero = borrar su fila (es un borrado real).
- Reducir `nucleus_count` con alguna nota o ausente en los núcleos que se quitan responde **409** y no cambia nada: primero hay que borrarlas (Confirmado). Cuentan también las de alumnos archivados; para borrarlas hay que restaurarlos (Propuesto).

### 3.4. Archivo

- Borrar un curso o un alumno lo **archiva**, y se puede recuperar (Confirmado).
- Lo archivado no aparece en listados ni filtros normales.
- Archivar un curso no toca sus alumnos ni sus notas.
- No hay borrado definitivo de cursos ni alumnos en la v1 (Propuesto). Cómo borrar datos a pedido se decide antes de publicar.

## 4. API (Propuesta)

Base `/api/v1`, JSON. Todo lo que no es `/auth/*` exige sesión y email verificado.

| Grupo | Método y ruta | Para qué |
| :--- | :--- | :--- |
| auth | `POST /auth/register` | Crear cuenta y mandar el mail de verificación |
| auth | `POST /auth/login` | Entrar con email y contraseña |
| auth | `POST /auth/google` | Entrar o registrarse con Google |
| auth | `POST /auth/refresh` | Renovar la sesión |
| auth | `POST /auth/logout` | Cerrar sesión |
| auth | `POST /auth/verify-email` | Confirmar el email |
| auth | `POST /auth/resend-verification` | Reenviar el mail |
| auth | `POST /auth/forgot-password` | Pedir link de recuperación |
| auth | `POST /auth/reset-password` | Guardar la contraseña nueva |
| me | `GET /me` · `PATCH /me` | Ver y editar el perfil, el tema y el color principal |
| courses | `GET /courses` · `POST /courses` | Listar (filtros `?school=` y `?schoolYear=`; `?archived=true` para los archivados) y crear |
| courses | `GET /courses/:courseId` · `PATCH` | Ver y editar (datos, color, ícono, `nucleusCount`, `passingScore`) |
| courses | `POST /courses/:courseId/archive` · `POST .../restore` | Archivar y recuperar |
| courses | `PUT /courses/order` | Guardar el orden de las cards |
| students | `GET /courses/:courseId/students` · `POST` | Listar (por apellido, con sus notas; `?archived=true`) y cargar |
| students | `GET /students/:studentId` · `PATCH` | Ver con sus notas y editar |
| students | `POST /students/:studentId/archive` · `POST .../restore` | Archivar y recuperar |
| grades | `PUT /students/:studentId/grades/:nucleus/:attempt` | Guardar `{ score }` (entero de 1 a 10) o `{ absent: true }` |
| grades | `DELETE /students/:studentId/grades/:nucleus/:attempt` | Vaciar el casillero |

Un núcleo fuera del rango del curso responde 400. Los alumnos se cargan uno por uno, sin importación (Confirmado); exportar notas: **Por definir (P12)**.

**Aislamiento:** toda consulta se filtra por la profesora autenticada (el `userId` sale solo del token, nunca del pedido). Un recurso de otra cuenta responde **404**, igual que uno inexistente. Compartir cursos: **Por definir (P9)**.

### Rutas del cliente (Propuestas)

| Ruta | Pantalla |
| :--- | :--- |
| `/login`, `/register` | Ingreso y registro |
| `/verify-email`, `/forgot-password`, `/reset-password` | Flujos por mail |
| `/` | Panel: cards de cursos (ordenables arrastrando), filtros por colegio y ciclo lectivo, "Crear curso" y estado vacío |
| `/archived` | Cursos archivados, para recuperarlos |
| `/settings` | Tema claro u oscuro y color principal |
| `/courses/:courseId` | Lista de alumnos del curso, con acceso a los archivados |
| `/courses/:courseId/students/:studentId` | **La misma pantalla** con el formulario del alumno abierto: panel lateral con la lista visible en notebook (Confirmado), pantalla completa en mobile (Propuesto) |

## 5. Seguridad

### 5.1. Sesión: qué token va dónde

| Token | Dura | Dónde vive | Para qué |
| :--- | :--- | :--- | :--- |
| **Access token** (JWT) | 15 min | Solo en la memoria de la página; viaja en `Authorization: Bearer` | Autoriza cada pedido de datos |
| **Refresh token** (JWT) | 30 días | Cookie `refresh_token`; en la base solo su hash | Pedir un access token nuevo |

La cookie lleva estas protecciones:

- **`httpOnly`:** el JavaScript de la página no puede leerla; un script malicioso no puede robarla.
- **`Secure`:** solo viaja por HTTPS (en producción).
- **`SameSite=Lax`:** otro sitio no puede usarla para hacer pedidos en nombre de la usuaria.
- **`path=/api/v1/auth`:** solo se envía a las rutas de sesión.

El refresh token se rota en cada uso (30 s de tolerancia para dos pestañas a la vez). Reusar uno viejo se trata como robo y cierra todas las sesiones.

### 5.2. Cuentas

- **Contraseñas:** hash con `bcryptjs` (costo ≥ 12); entre 8 caracteres y 72 bytes; nunca en respuestas ni logs.
- **Verificación de email (Resend):** sin verificar no se accede a los datos (`403 EMAIL_NOT_VERIFIED`). De cada token se guarda solo el hash.
- **Recuperación:** misma respuesta exista o no la cuenta; cambiar la contraseña cierra todas las sesiones.
- **Google OAuth:** el server verifica firma y audiencia del token de Google. Si se vincula con una cuenta sin verificar, se descarta su contraseña y sus sesiones.
- **Login fallido:** mismo mensaje exista o no el email.
- **Quién puede registrarse:** cualquiera que entre a la página (Confirmado).

### 5.3. Protección de la aplicación

| Riesgo | Medida |
| :--- | :--- |
| Fuerza bruta y abuso de mails | Rate limiting en `/auth/*` por IP y ruta (20 cada 15 min; `refresh` más holgado), contado en la base; `429` |
| CSRF y orígenes ajenos | CORS con lista fija, rechazo de `Origin` desconocido, cookie `SameSite=Lax` y datos solo con `Bearer` |
| Datos mal formados | Zod en body, query y params; límite de tamaño del body |
| Ataques desde el navegador | `helmet` en la API; en los estáticos HSTS, `nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy` y CSP |
| Secretos | Solo en variables de entorno; ningún `.env` se versiona |
| Logs | Sin nombres, emails, notas, tokens ni valores de consultas SQL |

Variables previstas: `DATABASE_URL`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `GOOGLE_CLIENT_ID`, `RESEND_API_KEY`, `MAIL_FROM`, `APP_URL`, `CORS_ALLOWED_ORIGINS`.

### 5.4. Privacidad

- Los alumnos son **menores**: se guarda lo mínimo (nombre, apellido y notas).
- El repositorio de GitHub es **público**: nunca datos reales de alumnos en código, pruebas, seeds, capturas ni documentos.

## 6. Entornos y pruebas

| Entorno | Base de datos |
| :--- | :--- |
| Desarrollo local | PostgreSQL en Docker (Confirmado), puerto **5434** (el 5433 ya lo usa tu otro proyecto); base `gestor_dev` |
| Pruebas | Mismo contenedor, base `gestor_test` |
| Producción | Neon (URL *pooled* para la app, directa para migraciones) |

| Nivel | Herramienta | Qué cubre como mínimo |
| :--- | :--- | :--- |
| Unitarias | Vitest | Nota final (vacíos, un intento, tres intentos); aprobación en el límite (con 7: 6 no, 7 sí) y con otra nota de aprobación del curso; ausente solo y con nota; recuperatorio opcional más bajo que no baja la final; validaciones |
| Integración | Vitest + Supertest contra Postgres real | Auth, aislamiento entre cuentas (404), cursos, alumnos, notas; cambiar la nota de aprobación; bajar núcleos sin notas y con notas (409, nada cambia); archivar y recuperar; 404 sobre archivados de otra cuenta |
| De punta a punta | Playwright: escritorio 1440 px y mobile 390 px | Registro, crear curso, cargar alumno y notas, archivar y recuperar |

Los datos de prueba son siempre ficticios.

## 7. PWA

- Instalable en Windows (Edge o Chrome) y en el teléfono (Android; iPhone con "Agregar a inicio") (Confirmado).
- `vite-plugin-pwa`: el service worker guarda solo la aplicación, **nunca respuestas de la API**, así no quedan datos de alumnos en el dispositivo.
- Funciona siempre con internet; no hay carga sin conexión (Confirmado).
- Nombre que muestra la app instalada: **"Gestora de Alumnos"** (Confirmado).

## 8. Despliegue

- **Vercel** publica desde la rama `production` (Confirmado); `develop` y `main` no despliegan. Flujo de ramas en [`CLAUDE.md`](../CLAUDE.md).
- **Base:** Neon (Confirmado). Las migraciones se aplican a mano antes de publicar, no durante el deploy.
- **Dominio:** `gestora-alumnos.matuserafini.com` (Confirmado). El repositorio de GitHub y la carpeta local siguen llamándose `gestor-alumnos`: solo el subdominio lleva "gestora".
- **Variables:** se cargan en Vercel, nunca en el repositorio.
