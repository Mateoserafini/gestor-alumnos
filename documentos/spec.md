# Especificación técnica — Gestora de Alumnos

Cómo está construido lo descripto en [`intent.md`](./intent.md), y qué falta construir: stack, datos, API, seguridad, pruebas y despliegue.

> **Estado:** fases 0 a 5 implementadas y publicadas en <https://gestora-alumnos.matuserafini.com>; mail y Google esperan sus claves ([`roadmap.md`](./roadmap.md)).
> **Marcas:** **Hecho** = está en el código · **Fase N** = falta. Aparte: **Confirmado** = lo dijiste vos; el resto es **Propuesto**, aunque ya esté hecho. **Por definir (Pn)** remite a `intent.md`.

## 1. Stack

**Confirmado:** la misma base de Utilities Modular Hub (Vite + Express + Drizzle).

| Capa | Tecnología | En el código |
| :--- | :--- | :--- |
| Repositorio | Monorepo con pnpm (`client/`, `server/`, `shared/`, `e2e/`); Node 26 | Hecho |
| Frontend | React 19, Vite, Tailwind CSS, TypeScript `strict`, TanStack Query | Hecho |
| Backend | Express 5, sin estado en memoria ni cron propios | Hecho |
| Base de datos | PostgreSQL: Docker en local (17), **Neon** en producción (18) | Hecho |
| Acceso a datos | Drizzle ORM con migraciones versionadas | Hecho |
| Validación | Zod en todo lo que entra y sale (Confirmado) | Hecho |
| Sesión | JWT con cookie `httpOnly` | Hecho |
| Google y mails | Google Identity Services y la API de Resend, sin SDK | Hecho; en producción esperan claves |
| Pruebas | Vitest, `node --test` (comandos) y Playwright | Hecho |
| Hosting | Vercel, subdominio propio | Hecho |
| App instalable | PWA | Fase 6 |

Turborepo no se adoptó: con tres paquetes no hace falta.

## 2. Estructura del monorepo

```text
client/   app/ · core/ (cliente HTTP, componentes, diseño, navegación) · features/ (auth, courses, students)
server/   config/ · core/ (errores, endpoint, middlewares) · modules/ (auth, me, courses, students, grades, health) · db/
shared/   esquemas Zod de entrada y respuesta, y cálculo de la nota final
e2e/      pruebas Playwright
scripts/  build para Vercel y comandos de producción
```

Código e identificadores en inglés; textos de la interfaz y documentación en español.

## 3. Modelo de datos

Claves `UUID` generadas por la base; fechas en `TIMESTAMPTZ`. Borrar una fila borra en cascada lo que cuelga de ella.

### 3.1. Cuentas (Hecho)

| Tabla | Columnas principales |
| :--- | :--- |
| `users` | `email` (único, en minúsculas), `password_hash` (nulo si solo entra con Google), `google_id` (único), `name`, `email_verified`, `theme` (`light` \| `dark`), `accent_color` (nulo: el de la app) |
| `refresh_tokens` | `user_id`, `token_hash`, `family_id`, `expires_at`, `revoked_at` |
| `rate_limits` | `key`, `hits`, `reset_at` |
| `email_verification_tokens` | `user_id` (clave), `token_hash`, `expires_at`: vence en 1 hora |
| `password_reset_tokens` | Igual; vence en 30 minutos |

De cada link se guarda solo el hash, sirve una vez y hay uno vigente por cuenta y tipo: pedir otro reemplaza al anterior.

La migración `0002` marcó como verificadas las cuentas que ya existían. Los cursos siguen a su dueña si cambia de id (`on update cascade`).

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

Base `/api/v1`, JSON. Públicas: `/health` y `/auth/*` (salvo `resend-verification`). El resto exige sesión; cursos, alumnos y notas exigen además el email verificado.

### 4.1. Rutas y errores (Hecho)

| Método y ruta | Para qué | Errores propios |
| :--- | :--- | :--- |
| `GET /health` | Estado de la API y la base | `503` sin base |
| `GET /auth/config` | Qué está disponible: `register`, `passwordReset`, `google` | — |
| `POST /auth/register` (201) | Crear cuenta y mandar el link | `409 EMAIL_TAKEN`, `503` sin mail |
| `POST /auth/login` | Entrar | `401 INVALID_CREDENTIALS` |
| `POST /auth/google` | Entrar o crear cuenta con Google | `401 GOOGLE_REJECTED`, `503` |
| `POST /auth/verify-email` | `{ token, password }`; verifica y abre sesión | `400 INVALID_TOKEN`, `401 INVALID_CREDENTIALS` |
| `POST /auth/resend-verification` (204) | Otro link; exige sesión | `502 MAIL_FAILED`, `503` |
| `POST /auth/forgot-password` (204) | Pedir el link de recuperación | `503` |
| `POST /auth/reset-password` (204) | `{ token, password }` | `400 INVALID_TOKEN`, `503` |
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

`503` de la tabla es `SERVICE_UNAVAILABLE`: falta la clave de ese servicio.

| Errores comunes | Cuándo |
| :--- | :--- |
| `400 VALIDATION_ERROR` · `400 INVALID_JSON` | Dato o JSON mal formado |
| `401 UNAUTHORIZED` | Falta el access token o venció |
| `403 EMAIL_NOT_VERIFIED` | Cursos, alumnos o notas sin email verificado |
| `403 FORBIDDEN_ORIGIN` | `Origin` que no está en la lista |
| `404 NOT_FOUND` | Ruta o recurso inexistente |
| `413 PAYLOAD_TOO_LARGE` · `415 UNSUPPORTED_MEDIA_TYPE` | Más de 100 kB · no es JSON |
| `429 RATE_LIMITED` | Límite alcanzado (§5.3) |
| `500 INTERNAL_ERROR` | Error del server, sin detalles |

### 4.2. Forma de las respuestas (Hecho)

Éxito: `{ data }`. Error: `{ error: { code, message, details } }`.

| `data` | Contenido |
| :--- | :--- |
| `{ user, accessToken }` (register, login, refresh, google, verify-email) | `user`: `id`, `email`, `name`, `emailVerified`, `theme`, `accentColor` |
| `{ user }` | `/me` |
| `/auth/config` | `register`, `passwordReset` y `google` (`clientId`, `nonce`, o nulo) |
| `{ course }` · `{ courses }` | `id`, `school`, `subject`, `gradeDivision`, `schoolYear`, `shift`, `color`, `icon`, `nucleusCount`, `passingScore`, `archivedAt`, `studentCount` |
| `{ student }` · `{ students }` | `id`, `courseId`, `firstName`, `lastName`, `archivedAt`, `nuclei` |
| `{ nucleus }` (notas; y cada `nuclei`) | `nucleus`, `attempts` (cada intento: `{ score, absent }` o `null`), `final` (`status`: `none`, `absent`, `passed`, `failed`; `score` en los dos últimos) |

**Aislamiento (Confirmado):** cada profesora ve solo lo suyo. El `userId` sale solo del token. Un recurso ajeno, inexistente o con id mal formado responde **el mismo 404**. Compartir cursos: **Por definir (P9)**.

### 4.3. Rutas del cliente

| Ruta | Pantalla |
| :--- | :--- |
| `/login`, `/register` | Ingreso y registro; con sesión, redirigen (Hecho) |
| `/verify-email`, `/reset-password` | A donde llevan los links, con o sin sesión (Hecho) |
| `/forgot-password` | Pedir el link de recuperación (Hecho) |
| `/` | Carpetas de cursos y "Crear curso" (Hecho) · arrastrar y filtrar (fase 6) |
| `/archived` | Cursos archivados (Hecho) |
| `/courses/:courseId` | Lista de alumnos y archivados (Hecho) |
| `/courses/:courseId/students/:studentId` | La misma pantalla con el panel del alumno; en mobile, pantalla completa (Hecho) |
| `/_diseno` | Muestrario, solo en desarrollo (Hecho) |
| `/settings` | Tema y color (fase 6) |

Sin email verificado, las rutas privadas muestran "Revisá tu correo", con reenviar, comprobar y salir.

### 4.4. Sesión en el cliente (Hecho)

- El access token vive solo en memoria; en `localStorage` queda solo el tema.
- Ante un `401 UNAUTHORIZED` renueva (un único pedido compartido) y reintenta una vez.
- Solo `INVALID_SESSION` cierra la sesión. Con `429`, `5xx` o sin red al abrir, ofrece reintentar.
- Salir se avisa a las otras pestañas; salir o cambiar de cuenta borra los datos en memoria.
- Si la sesión vence, `/login` lo explica y avisa si quedó algo sin guardar. Si se cerró desde otra pestaña, muestra un aviso solo cuando quedó algo sin guardar.
- El token de un link se lee del `#` de la dirección y se saca de la barra y del historial.
- El script de Google se baja solo en el ingreso y el registro.
- Las respuestas se validan con los mismos esquemas de `shared/`.
- Las lecturas se reintentan 2 veces ante red o `5xx`, y se releen al volver a la ventana. Las escrituras nunca se reintentan solas.

### 4.5. Guardado de notas y teclado (Hecho)

- Cada casillero se guarda solo; la final es la que devuelve el server.
- Una nota escrita se manda aunque ya se vea igual: la pantalla puede estar atrasada. Vaciar lo que ya se ve vacío no manda nada.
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

Cookie: `httpOnly`, `SameSite=Lax`, `path=/api/v1/auth` y `Secure` en producción o en Vercel.

| Situación | Qué pasa |
| :--- | :--- |
| Cada ingreso | Abre una familia de tokens |
| Renovar | El token se rota; cada uno tiene **un solo sucesor** |
| Repetirlo dentro de 30 s | Devuelve ese mismo sucesor (si ya se rotó, solo un access token) |
| Reusarlo después | Se trata como robo: cierra **todas** las sesiones |
| Salir | Cierra la familia entera |
| Renovar y salir a la vez | Van de a uno por cuenta |

El access token no se revoca: sigue sirviendo hasta que vence (15 min como mucho).

### 5.2. Cuentas (Hecho)

- **Contraseñas:** `bcryptjs` costo 12; de 8 caracteres a 72 bytes.
- **Login fallido:** mismo mensaje y mismo trabajo exista o no el email.
- **Registro (Confirmado):** cualquiera que entre a la página. Responde `409` si el email ya existe.
- **Email verificado:** se mira en la base en cada pedido de datos, no en el token.
- **Verificar:** hace falta el link **y la contraseña**. El link solo no alcanza: así nadie registra un mail ajeno y consigue que su dueña le active la cuenta.
- **Recuperar:** responde siempre a los 4 s, exista o no la cuenta y salga o no el mail.
- **Mails:** el link lleva el token en el `#` (no llega a los logs del server) y no incluyen el nombre.

**Probar que el email es tuyo** (verificar, restablecer o entrar con Google) cierra las sesiones y los links anteriores. Si la cuenta nunca se había verificado, además cambia de id: no sirve ningún access token ya emitido.

| Google | Regla |
| :--- | :--- |
| Qué se verifica | Firma, emisor, audiencia, vencimiento, email verificado y `nonce` |
| `nonce` | Hash de un secreto guardado en la cookie `google_nonce`: un token robado no sirve en otro navegador |
| Cuenta nueva | Nace verificada y sin contraseña |
| Cuenta verificada con ese email | Se le enlaza Google |
| Cuenta **sin verificar** con ese email | Se la queda quien entra con Google: se descartan la contraseña y las sesiones |
| Ya enlazada a otra cuenta de Google | Se rechaza |

**Sin claves (Hecho):** sin `RESEND_API_KEY` y `MAIL_FROM`, en producción no se puede registrar con email ni recuperar la contraseña (`503`); entrar sigue andando. En local, el link sale por la consola del server. Sin `GOOGLE_CLIENT_ID` no aparece el botón.

### 5.3. Protección de la aplicación (Hecho)

| Tema | Medida |
| :--- | :--- |
| Límite por IP y ruta (`/auth/*`) | 20 cada 15 min; `refresh` y `config`, 200 |
| Límite por email | 30 contraseñas fallidas cada 15 min (ingreso y link de verificación juntos); el email se guarda como HMAC; restablecer lo borra |
| Límite de mails por casilla | 5 por hora y por tipo (registro, recuperación, reenvío); `ana+algo@` cuenta como `ana@` |
| Límite por cuenta | 1500 pedidos privados cada 15 min |
| Cuerpo | Solo JSON (`415`), hasta 100 kB |
| Entrada | Zod en body, query y params; el byte nulo se rechaza |
| Nombres | Sin caracteres de control, invisibles ni de dirección del texto |
| Salida | Toda respuesta pasa por su esquema Zod; lo que no figura no sale |
| Guardas | Una prueba recorre las rutas y ESLint impide saltear `endpoint()`, leer la entrada sin validar o armar SQL |
| Aislamiento | 404 idéntico para lo ajeno, lo inexistente y lo mal formado |
| SQL | Solo consultas parametrizadas con Drizzle |
| Base | Pool de 5; 3 s para conectar, 5 s por consulta. Con la URL *pooled* de Neon el tope es solo del lado del cliente: el *pooler* rechaza `statement_timeout` |
| Caché | API `no-store`; `assets/` un año e inmutables; el resto `no-cache` |
| Navegador (API) | `helmet` con CSP `default-src 'none'`, sin marcos |
| Orígenes | Lista fija: CORS y rechazo de `Origin` desconocido |
| Logs | Sin nombres, emails, notas, tokens ni valores de consultas |

**Cabeceras de las páginas** ([`vercel-output.mjs`](../scripts/lib/vercel-output.mjs)):

- `Content-Security-Policy`: todo cerrado salvo lo propio y lo que pide Google (`accounts.google.com/gsi/`). Los estilos en línea se permiten por su botón; los scripts en línea no.
- `Strict-Transport-Security` (2 años, con subdominios), `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`.
- `Referrer-Policy: strict-origin-when-cross-origin` y `Permissions-Policy` sin cámara, micrófono ni ubicación.

### 5.4. Variables de entorno (Hecho)

| Variable | Regla |
| :--- | :--- |
| `DATABASE_URL`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` | Obligatorias en producción |
| `CORS_ALLOWED_ORIGINS` | Tiene que incluir el origen de la app; si no, sus propias escrituras reciben `403` |
| `APP_URL` | Origen de los links; en producción, `https` |
| `NODE_ENV`, `PORT` | `PORT` solo se usa en local |
| `RESEND_API_KEY`, `MAIL_FROM` | Opcionales, van juntas |
| `GOOGLE_CLIENT_ID` | Opcional |

En local hay valores por defecto (no hace falta `.env`).

### 5.5. Privacidad

- Los alumnos son **menores**: solo nombre, apellido y notas.
- El repositorio es **público** (Confirmado): nunca datos reales en código, pruebas, seeds, capturas ni documentos.

## 6. Entornos y pruebas

| Uso | Base | Puertos (server / client) |
| :--- | :--- | :--- |
| Desarrollo (`pnpm dev`) | `gestor_dev` | 3001 / 5174 |
| Vitest | `gestor_test` | — |
| E2E (`pnpm e2e`) | `gestor_test` | 3101 / 5274, así conviven con `pnpm dev` |
| Producción | Neon (*pooled* para la app, directa para migrar) | — |

Postgres local en Docker (Confirmado), puerto **5434**. Es la versión 17 y Neon la 18: nada se prueba automáticamente contra la 18.

**Datos de prueba (Hecho):** `pnpm db:seed` crea la cuenta demo local `demo@gestora.test` y muestra cómo entrar. Rehace solo esa cuenta. Se niega en producción o Vercel, y si la base no es `gestor_dev` en `localhost` (o la URL lleva parámetros).

| Nivel | Qué cubre |
| :--- | :--- |
| Unitarias (Vitest) | Nota final, esquemas y componentes |
| Integración (Vitest + Supertest, Postgres real) | Sesión, verificación, recuperación, Google, aislamiento, cursos, alumnos, notas, archivo y protecciones |
| Comandos (`node --test`) | Migración, variables, cuenta demo y salida para Vercel, con Neon y Vercel falsos |
| De punta a punta (Playwright, 1440 y 390 px) | Registro y verificación, recuperación, cursos, alumnos, notas, archivo; los mails quedan en memoria |

`pnpm gate` corre tipos, lint, pruebas y E2E. El workflow `.github/workflows/gate.yml` lo repite en GitHub con cada push a `develop`.

## 7. PWA (fase 6)

- Instalable en Windows y en el teléfono (Confirmado), con el nombre **"Gestora de Alumnos"** (Confirmado).
- `vite-plugin-pwa`: el service worker guarda solo la aplicación, **nunca respuestas de la API**.
- Funciona siempre con internet (Confirmado).

## 8. Despliegue (Hecho)

| Pieza | Cómo es |
| :--- | :--- |
| Dirección | <https://gestora-alumnos.matuserafini.com> (Confirmado); DNS en Cloudflare |
| Vercel | Proyecto `gestora-alumnos`. Publica solo `production` (Confirmado): `vercel-ignore.mjs` saltea las demás ramas |
| Build | `pnpm build:vercel`: client estático y la API como **una sola función** Node 26, en São Paulo (`gru1`), hasta 30 s |
| Neon | Proyecto `gestora-alumnos`, región São Paulo (`aws-sa-east-1`), Postgres 18 |
| Variables | En Vercel, nunca en el repositorio |
| Cuenta demo | `demo@gestora-alumnos.matuserafini.com`; la contraseña no está en el repositorio |

### 8.1. Publicar

Necesita `neonctl` y `vercel` con la sesión iniciada. Los comandos están en [`CLAUDE.md`](../CLAUDE.md). Sin `--yes` solo muestran el plan.

1. Probar en local (`pnpm gate`).
2. Si hay migraciones: `migrate-prod` con `--dry-run` y después con `--yes`. Crea antes una rama de backup.
3. Llevar `develop` a `production` y a `main`, y hacer push. Vercel publica solo `production`.
4. Comprobar `/api/v1/health`, el ingreso y una pantalla con datos.

| Comando | Cuándo |
| :--- | :--- |
| `set-vercel-env` | Primera vez o si cambia la base. Carga `DATABASE_URL`, los dos secretos JWT y las no secretas; conserva los JWT que ya están. Antes hay que vincular el repositorio (`vercel link`) |
| `seed-demo-prod` | Crear o rehacer la cuenta demo. Lee la contraseña de `DEMO_PASSWORD` y no toca otras cuentas |
| `check-csp.mjs` | Revisar la CSP contra una base de pruebas local, tras `pnpm build:vercel` |

`RESEND_API_KEY`, `MAIL_FROM` y `GOOGLE_CLIENT_ID` se cargan a mano en Vercel. Una variable nueva vale recién en el despliegue siguiente.

### 8.2. Volver atrás

| Qué falló | Cómo |
| :--- | :--- |
| La app (**Propuesto**, sin probar) | En Vercel, volver al despliegue anterior. No deshace migraciones |
| Una migración | Restaurar la rama de backup con `neonctl branches restore`: **pierde lo escrito después**. `migrate-prod` muestra el comando completo si termina bien; si falla, solo el nombre del backup |
