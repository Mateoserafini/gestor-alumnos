# Especificación técnica — Gestora de Alumnos

Cómo está construido lo descripto en [`intent.md`](./intent.md), y qué falta construir: stack, datos, API, seguridad, pruebas y despliegue.

> **Estado:** fases 0 a 6 publicadas en <https://gestora-alumnos.matuserafini.com> ([sesión 04](./sesiones/sesion-04.md)). Observaciones, borrado definitivo y demos están construidos; su publicación se anota en la [sesión 05](./sesiones/sesion-05.md). Mail y Google están encendidos; falta ver un mail en una casilla real.
> **Marcas:** **Hecho** = está en el código. Aparte: **Confirmado** = lo dijiste vos; el resto es **Propuesto**, aunque ya esté hecho. **Por definir (Pn)** remite a `intent.md`.

## 1. Stack

**Confirmado:** la misma base de Utilities Modular Hub (Vite + Express + Drizzle).

| Capa | Tecnología | En el código |
| :--- | :--- | :--- |
| Repositorio | Monorepo con pnpm (`client/`, `server/`, `shared/`, `e2e/`); Node 26 | Hecho |
| Frontend | React 19, Vite, Tailwind CSS, TypeScript `strict`, TanStack Query, dnd-kit (orden) | Hecho |
| Backend | Express 5, sin cron. El único estado en memoria es un contador, por instancia, de las demos que se están creando (§5.6) | Hecho |
| Base de datos | PostgreSQL: Docker en local (17), **Neon** en producción (18) | Hecho |
| Acceso a datos | Drizzle ORM con migraciones versionadas | Hecho |
| Validación | Zod en todo lo que entra y sale (Confirmado) | Hecho |
| Sesión | JWT con cookie `httpOnly` | Hecho |
| Google y mails | Google Identity Services y la API de Resend, sin SDK | Hecho; falta ver un mail en una casilla real |
| Pruebas | Vitest, `node --test` (comandos) y Playwright | Hecho |
| Hosting | Vercel, subdominio propio | Hecho |
| App instalable | PWA con `vite-plugin-pwa` (§7) | Hecho |

Turborepo no se adoptó: con tres paquetes no hace falta.

## 2. Estructura del monorepo

```text
client/   app/ (incluye pwa/) · core/ (cliente HTTP, componentes, diseño, navegación) · features/ (auth, courses, settings, students)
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
| `users` | `email` (único, en minúsculas), `password_hash` (nulo si solo entra con Google), `google_id` (único), `name`, `email_verified`, `theme` (`light` \| `dark`), `accent_color` (nulo: el de la app), `demo_expires_at` (con valor, es una demo: §5.6) |
| `refresh_tokens` | `user_id`, `token_hash`, `family_id`, `expires_at`, `revoked_at` |
| `rate_limits` | `key`, `hits`, `reset_at` |
| `email_verification_tokens` | `user_id` (clave), `token_hash`, `expires_at`: vence en 1 hora |
| `password_reset_tokens` | Igual; vence en 30 minutos |

De cada link se guarda solo el hash, sirve una vez y hay uno vigente por cuenta y tipo: pedir otro reemplaza al anterior.

La migración `0002` marcó como verificadas las cuentas que ya existían. Los cursos siguen a su dueña si cambia de id (`on update cascade`).

| Migración | Qué agrega |
| :--- | :--- |
| `0003` | `students.observations`, con `''` por defecto: la app anterior sigue cargando alumnos |
| `0004` | `users.demo_expires_at`, su índice y un `CHECK`: una demo no puede tener contraseña ni Google |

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
| `observations` | Texto de la profesora, hasta 5000 caracteres; vacío si no hay (Confirmado que sea largo y editable) |
| `archived_at` | Con valor, está archivado |

No se guarda nada más del alumno. Eliminarlo para siempre borra la fila, con sus observaciones, y en cascada sus notas (§3.4).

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
| Archivar | Borrar un curso o alumno activo lo archiva y se puede recuperar (Confirmado). Repetirlo no cambia nada |
| Alcance | Archivar un curso no toca sus alumnos, notas ni observaciones |
| Solo lectura | Lo archivado no se modifica, tampoco las observaciones: **409** (**Propuesto**, sin tu confirmación). Sí se puede eliminar para siempre |
| Orden de cursos | Uno nuevo o restaurado va al final. Guardar el orden exige todos los cursos activos, una vez cada uno |
| Orden de alumnos | Apellido y nombre con orden en español (ignora mayúsculas y tildes; ñ después de n). Entre homónimos, el cargado antes |
| Borrado definitivo | Solo de un curso o alumno **archivado** (Confirmado); se lleva en cascada alumnos, notas y observaciones. No toca otros cursos, alumnos ni cuentas |
| Borrado en curso archivado | Un alumno archivado se puede eliminar sin restaurar el curso |
| Confirmación | Se escribe el apellido, o el año y división (sin distinguir mayúsculas, tildes ni espacios de más; `°` y `º` valen lo mismo). La del curso cuenta también los alumnos archivados |
| Reintentar | Un `404` al eliminar cuenta como eliminado (se pudo perder la respuesta). La confirmación queda abierta para reintentar |
| "Atrás" | Mientras se elimina un curso, el "atrás" del navegador no hace nada |

## 4. API

Base `/api/v1`, JSON. Públicas: `/health` y `/auth/*` (salvo `resend-verification` y `logout-all`; `demo` incluida). El resto exige sesión; cursos, alumnos y notas exigen además el email verificado.

### 4.1. Rutas y errores (Hecho)

| Método y ruta | Para qué | Errores propios |
| :--- | :--- | :--- |
| `GET /health` | Estado de la API y la base | `503` sin base |
| `GET /auth/config` | Qué está disponible: `register`, `passwordReset`, `google` | — |
| `POST /auth/register` (201) | Crear cuenta y mandar el link | `409 EMAIL_TAKEN`, `503` sin mail |
| `POST /auth/login` | Entrar | `401 INVALID_CREDENTIALS` |
| `POST /auth/demo` (201) | Crear una demo y abrir sesión; sin cuerpo | `429 RATE_LIMITED`, `503 DEMO_FULL`, `503 DEMO_BUSY` |
| `POST /auth/google` | Entrar o crear cuenta con Google | `401 GOOGLE_REJECTED`, `503` |
| `POST /auth/verify-email` | `{ token, password }`; verifica y abre sesión | `400 INVALID_TOKEN`, `401 INVALID_CREDENTIALS` |
| `POST /auth/resend-verification` (204) | Otro link; exige sesión | `502 MAIL_FAILED`, `503` |
| `POST /auth/forgot-password` (204) | Pedir el link de recuperación | `503` |
| `POST /auth/reset-password` (204) | `{ token, password }` | `400 INVALID_TOKEN`, `503` |
| `POST /auth/refresh` | Renovar la sesión | `401 INVALID_SESSION` |
| `POST /auth/logout` (204) | Salir; si es una demo, la borra | — |
| `POST /auth/logout-all` (204) | Cerrar las sesiones de todos los dispositivos; exige access token (no email verificado), sin cuerpo, y borra la cookie. Una demo también se borra | `401` sin token o sin cuenta |
| `GET /me` · `PATCH /me` | Perfil, tema y color principal | `401` si la cuenta ya no existe |
| `GET /courses` | `?school=`, `?schoolYear=`, `?archived=true` | — |
| `POST /courses` (201) | Crear | — |
| `GET /courses/:courseId` · `PATCH` | Ver y editar | `409 COURSE_ARCHIVED`, `409 NUCLEI_IN_USE` (solo `PATCH`) |
| `POST /courses/:courseId/archive` · `/restore` | Archivar y recuperar | — |
| `DELETE /courses/:courseId` (204) | Eliminar para siempre un curso archivado | `409 COURSE_NOT_ARCHIVED` |
| `PUT /courses/order` | Orden de las carpetas | `400 INVALID_COURSE_ORDER` |
| `GET /courses/:courseId/students` | Lista con notas; `?archived=true` | — |
| `POST /courses/:courseId/students` (201) | Cargar un alumno | `409 COURSE_ARCHIVED` |
| `GET /students/:studentId` | Ver con sus notas y observaciones | — |
| `PATCH /students/:studentId` | Editar nombre u `observations` (cambio parcial) | `409 COURSE_ARCHIVED`, `409 STUDENT_ARCHIVED` |
| `DELETE /students/:studentId` (204) | Eliminar para siempre un alumno archivado | `409 STUDENT_NOT_ARCHIVED` |
| `POST /students/:studentId/archive` · `/restore` | Archivar y recuperar | `409 COURSE_ARCHIVED` |
| `PUT /students/:studentId/grades/:nucleus/:attempt` | `{ score }` o `{ absent: true }` | `400 INVALID_NUCLEUS`, `400 INVALID_ATTEMPT`, `409` de archivado |
| `DELETE /students/:studentId/grades/:nucleus/:attempt` | Vaciar el casillero | Los mismos que `PUT` |

`503` de la tabla es `SERVICE_UNAVAILABLE`: falta la clave de ese servicio.

| Errores comunes | Cuándo |
| :--- | :--- |
| `400 VALIDATION_ERROR` · `400 INVALID_JSON` | Dato o JSON mal formado |
| `401 UNAUTHORIZED` | Falta el access token o venció |
| `403 EMAIL_NOT_VERIFIED` | Cursos, alumnos o notas sin email verificado |
| `403 DEMO_LIMIT` | Una demo llegó a su máximo de cambios (§5.6) |
| `403 FORBIDDEN_ORIGIN` | `Origin` que no está en la lista |
| `404 NOT_FOUND` | Ruta o recurso inexistente |
| `413 PAYLOAD_TOO_LARGE` · `415 UNSUPPORTED_MEDIA_TYPE` | Más de 100 kB · no es JSON |
| `429 RATE_LIMITED` | Límite alcanzado (§5.3) |
| `500 INTERNAL_ERROR` | Error del server, sin detalles: "Algo falló de nuestro lado. Esperá un momento y probá de nuevo." |

### 4.2. Forma de las respuestas (Hecho)

Éxito: `{ data }`. Error: `{ error: { code, message, details } }`.

| `data` | Contenido |
| :--- | :--- |
| `{ user, accessToken }` (register, login, refresh, google, verify-email, demo) | `user`: `id`, `email`, `name`, `emailVerified`, `theme`, `accentColor` y, solo en una demo, `demoExpiresAt` |
| `{ user }` | `/me` |
| `/auth/config` | `register`, `passwordReset` y `google` (`clientId`, `nonce`, o nulo) |
| `{ course }` · `{ courses }` | `id`, `school`, `subject`, `gradeDivision`, `schoolYear`, `shift`, `color`, `icon`, `nucleusCount`, `passingScore`, `archivedAt`, `studentCount` |
| `{ student }` · `{ students }` | `id`, `courseId`, `firstName`, `lastName`, `archivedAt`, `nuclei`. `GET` y `PATCH` de un alumno suman `observations`; la lista nunca las manda |
| `{ nucleus }` (notas; y cada `nuclei`) | `nucleus`, `attempts` (cada intento: `{ score, absent }` o `null`), `final` (`status`: `none`, `absent`, `passed`, `failed`; `score` en los dos últimos) |

**Aislamiento (Confirmado):** cada profesora ve solo lo suyo. El `userId` sale solo del token. Un recurso ajeno, inexistente o con id mal formado responde **el mismo 404**. Compartir cursos: **Por definir (P9)**.

### 4.3. Rutas del cliente

| Ruta | Pantalla |
| :--- | :--- |
| `/login`, `/register` | Ingreso y registro; con sesión, redirigen (Hecho) |
| `/verify-email`, `/reset-password` | A donde llevan los links, con o sin sesión (Hecho) |
| `/forgot-password` | Pedir el link de recuperación (Hecho) |
| `/` | Carpetas de cursos, "Crear curso", orden y filtros `?colegio=&ciclo=` (§4.6) (Hecho) |
| `/archived` | Cursos archivados (Hecho) |
| `/courses/:courseId` | Lista de alumnos y archivados (Hecho) |
| `/courses/:courseId/students/:studentId` | La misma pantalla con el panel del alumno; en mobile, pantalla completa (Hecho) |
| `/_diseno` | Muestrario, solo en desarrollo (Hecho) |
| `/settings` | Preferencias: apariencia, cuenta y sesiones (§4.6) (Hecho) |

Sin email verificado, las rutas privadas muestran "Revisá tu correo", con reenviar, comprobar y salir.

### 4.4. Sesión en el cliente (Hecho)

- El access token vive solo en memoria; en `localStorage` quedan solo el tema y una marca de que la sesión era una demo (para decir que terminó).
- Ante un `401 UNAUTHORIZED` renueva (un único pedido compartido) y reintenta una vez.
- Solo `INVALID_SESSION` cierra la sesión. Con `429`, `5xx` o sin red al abrir, ofrece reintentar (y reintenta sola cuando vuelve la conexión, también si volvió con el pedido todavía en camino).
- Salir se avisa a las otras pestañas; salir o cambiar de cuenta borra los datos en memoria.
- Si salir falla después de "Descartar", lo no guardado sigue protegido y el error queda a la vista.
- Si la sesión vence, `/login` lo explica y, si había notas sin guardar o un borrador de observaciones, agrega: "Quedó algo sin guardar: cuando entres, revisalo y volvé a cargarlo." El borrador no se guarda en ningún lado. Si se cerró desde otra pestaña, muestra un aviso solo cuando quedó algo sin guardar.
- El token de un link se lee del `#` de la dirección y se saca de la barra y del historial.
- El script de Google se baja solo en el ingreso y el registro, y **nunca convive con datos de alumnos**: si la página lo tiene, al entrar se vuelve a cargar de cero.
- Cambiar de cuenta descarta lo que esperaba (notas, preferencias, filtros, avisos). Un pedido **nunca se reintenta con el token de otra cuenta**.
- Tema, color y nombre se releen de `/me` al volver a la ventana; lo leído antes o durante un guardado se ignora.
- Las respuestas se validan con los mismos esquemas de `shared/`.
- Las lecturas se reintentan 2 veces ante red o `5xx`, y se releen al volver a la ventana o la conexión. Las escrituras nunca se reintentan solas.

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
- El nombre del alumno y las observaciones se guardan con "Guardar"; lo no guardado se avisa antes de perderlo.
- Las observaciones se leen al abrir el alumno: hasta entonces no se puede escribir, para no pisarlas. Desde 4500 caracteres se ve el contador, y en lo archivado son de solo lectura.

| Tecla | Hace |
| :--- | :--- |
| `1` a `9`, y `1` `0` | Carga la nota |
| `A` | Ausente |
| Suprimir o Retroceso | Vacía |
| Flechas · Enter / Shift+Enter · Tab | Mueve · baja / sube · sigue al costado |
| Av Pág / Re Pág | Alumno siguiente o anterior, mismo casillero |

### 4.6. Panel y preferencias (Hecho)

| Tema | Regla |
| :--- | :--- |
| Ordenar | Se arrastra desde la agarradera: mouse, dedo o teclado |
| Guardar el orden | Se ve al soltar; va **de a un pedido** y gana el último. Si falla, vuelve como estaba y lo dice, aunque ya esté en otra pantalla. `INVALID_COURSE_ORDER`: avisa y relee los cursos |
| Filtros | Colegio y ciclo lectivo, en el client y en la dirección (`?colegio=&ciclo=`). Se conservan al volver al panel; si ocultan lo recién guardado, se quitan |
| Ordenar con filtro | Se mueven las visibles; **las ocultas conservan su lugar**. Se manda la lista completa |
| Tema y color | Claro u oscuro, y seis colores principales fijos (Coral, el de la app, Frambuesa, Ciruela, Violeta, Azul, Petróleo). Se ven en el acto y se guardan en la cuenta; si falla, vuelven atrás con aviso |
| Nombre | Se edita y se guarda con "Guardar"; el email solo se lee |
| Sesiones | "Cerrar sesión en todos los dispositivos", con confirmación. Los otros pueden tardar hasta 15 minutos. Si falla: "No pudimos confirmar que se cerraran las sesiones." |
| Sin destello | `public/theme-boot.js` pone el tema guardado antes del primer pintado; es un archivo porque la CSP no admite scripts en línea |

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
| En una demo | Al rotar se borran los rotados hace más de 30 s: reusar uno responde `401` sin cerrar las demás |
| Salir | Cierra la familia entera; si es una demo, borra la cuenta |
| Cerrar en todos los dispositivos | Borra todos los refresh tokens de la cuenta; si es una demo, también la cuenta |
| Renovar y salir a la vez | Van de a uno por cuenta |

El access token no se revoca: aun después de cerrar las sesiones, sigue sirviendo hasta que vence (15 min como mucho).

### 5.2. Cuentas (Hecho)

- **Contraseñas:** `bcryptjs` costo 12; de 8 caracteres a 72 bytes.
- **Login fallido:** mismo mensaje y mismo trabajo exista o no el email.
- **Registro (Confirmado):** cualquiera que entre a la página. Responde `409` si el email ya existe.
- **Email verificado:** se mira en la base en cada pedido de datos, no en el token.
- **Verificar:** hace falta el link **y la contraseña**. El link solo no alcanza: así nadie registra un mail ajeno y consigue que su dueña le active la cuenta.
- **Recuperar:** responde siempre a los 4 s, exista o no la cuenta y salga o no el mail.
- **Aviso de contraseña cambiada:** al restablecerla llega un mail sin token ni nombre; si no sale, el cambio vale igual.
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
| Límite por IP y ruta (`/auth/*`) | 20 cada 15 min; `config`, 200 |
| Límite de `refresh` | 200 cada 15 min: por cuenta si trae una cookie firmada y sin vencer; si no, por IP |
| Límite de `logout` | Cada 15 min: 200 por cuenta con esa cookie; sin ella, 20 por IP |
| Contadores vencidos | Guardan IPs: al abrir una ventana se borran hasta 100. Si falla, el pedido sigue |
| Límite por email | 30 contraseñas fallidas cada 15 min (ingreso y link de verificación juntos); el email se guarda como HMAC; restablecer lo borra |
| Límite de mails por casilla | 5 por hora y por tipo (registro, recuperación, reenvío); `ana+algo@` cuenta como `ana@` |
| Límite por cuenta | 1500 pedidos privados (y `logout-all`) cada 15 min |
| Límites de demo | §5.6 |
| Cuerpo | Solo JSON (`415`), hasta 100 kB |
| Entrada | Zod en body, query y params; el byte nulo se rechaza |
| Nombres | Sin caracteres de control, invisibles ni de dirección del texto |
| Observaciones | Lo mismo, y además admiten saltos de línea y tabulaciones; el unidor de ancho cero, solo adentro de un emoji |
| Salida | Toda respuesta correcta pasa por su esquema Zod; lo que no figura no sale. Los errores los arma un único manejador |
| Guardas | Una prueba recorre las rutas y ESLint impide saltear `endpoint()`, leer la entrada sin validar o armar SQL |
| Aislamiento | 404 idéntico para lo ajeno, lo inexistente y lo mal formado |
| SQL | Solo consultas parametrizadas con Drizzle |
| Base | Pool de 5; 3 s para conectar, 5 s por consulta. Con la URL *pooled* de Neon el tope es solo del lado del cliente: el *pooler* rechaza `statement_timeout` |
| Caché | API `no-store`; `assets/` un año e inmutables; el resto `no-cache` |
| Navegador (API) | `helmet` con CSP `default-src 'none'`, sin marcos |
| Orígenes | Lista fija: CORS y rechazo de `Origin` desconocido |
| Logs | Sin nombres, emails, notas, tokens ni valores de consultas |

**Cabeceras de las páginas** ([`vercel-output.mjs`](../scripts/lib/vercel-output.mjs)):

- `Content-Security-Policy`: todo cerrado salvo lo propio (también `worker-src` y `manifest-src`) y lo que pide Google (`accounts.google.com/gsi/`). Los estilos en línea se permiten por su botón; los scripts en línea no.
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

- Los alumnos son **menores**: solo nombre, apellido, notas y las observaciones de su profesora. Las observaciones son texto libre y privado: no van en la lista ni en los logs.
- Eliminar para siempre borra de la base al alumno con sus notas y observaciones, o el curso con todo lo suyo. Los **backups y el historial de restauración de Neon** pueden conservar una copia por un tiempo, y las ramas de backup de `migrate-prod` quedan hasta que alguien las borre.
- El repositorio es **público** (Confirmado): nunca datos reales en código, pruebas, seeds, capturas ni documentos.

### 5.6. Demos sin registro (Hecho)

"Probar sin registrarte" está en el ingreso y el registro (Confirmado, igual que las 24 horas; los topes son Propuestos).

| Tema | Regla |
| :--- | :--- |
| Qué es | Una cuenta propia por visitante, verificada, sin contraseña ni Google, con email `@demo.invalid` y datos inventados (6 cursos, uno archivado) |
| Duración | 24 horas; ningún token pasa de ese momento |
| Aviso | Una franja en toda la app dice cuándo se borra y ofrece "Crear mi cuenta", que sale de la demo |
| Salir | La borra en el acto, con todo lo suyo, y libera su lugar (no devuelve el cupo de la IP) |
| Por IP | 6 cada 24 horas (`429`). Un intento que responde `503` no cuenta |
| Demos vivas | 50 como máximo (`503 DEMO_FULL`) |
| A la vez | 2 creaciones por instancia del server; si no, o si otra se está anotando hace más de medio segundo, `503 DEMO_BUSY` |
| Cambios | En toda su vida, 600 pedidos de escritura sobre cursos, alumnos y notas, y 200 kB en total entre sus cuerpos (`403 DEMO_LIMIT`) |
| Lugar que ocupan | Peor caso medido, con todas las demos al tope: unos 32 MB (el diseño lo acota en 60 MB) |
| Borrado de vencidas, sin cron | Al crear una demo, o cuando un contador de límites abre una ventana, se borran hasta 5. Sin visitas, quedan en la base aunque ya no se pueda entrar |
| Con muchas IP | Con 5 o más se pueden ocupar todas las demos por un día |
| Lo que no tiene | No recibe mails, y Preferencias no muestra el email ni "cerrar en todos los dispositivos" |

## 6. Entornos y pruebas

| Uso | Base | Puertos (server / client) |
| :--- | :--- | :--- |
| Desarrollo (`pnpm dev`) | `gestor_dev` | 3001 / 5174 |
| Vitest | `gestor_test` | — |
| E2E (`pnpm e2e`) | `gestor_test` | 3101 / 5274, así conviven con `pnpm dev` |
| Producción | Neon (*pooled* para la app, directa para migrar) | — |

Postgres local en Docker (Confirmado), puerto **5434**. Es la versión 17 y Neon la 18: nada se prueba automáticamente contra la 18.

**Datos de prueba (Hecho):** la cuenta demo local, la de producción y las de "Probar sin registrarte" cargan los mismos datos inventados ([`seed-data.ts`](../server/src/db/seed-data.ts)). `pnpm db:seed` crea la local, `demo@gestora.test`, y muestra cómo entrar. Rehace solo esa cuenta. Se niega en producción o Vercel, y si la base no es `gestor_dev` en `localhost` (o la URL lleva parámetros).

| Nivel | Qué cubre |
| :--- | :--- |
| Unitarias (Vitest) | Nota final, esquemas, componentes y contraste de los colores |
| Integración (Vitest + Supertest, Postgres real) | Sesión, verificación, recuperación, Google, demos, aislamiento, cursos, alumnos, observaciones, notas, archivo, borrado y protecciones |
| Comandos (`node --test`) | Migración, variables, cuenta demo y salida para Vercel, con Neon y Vercel falsos |
| De punta a punta (Playwright, 1440 y 390 px) | Registro y verificación, recuperación, demo, cursos, orden y filtros, alumnos, observaciones, notas, archivo, borrado, preferencias y PWA (sobre el build); los mails quedan en memoria |

Vitest y E2E comparten `gestor_test`: **nunca a la vez**. El E2E vacía `rate_limits` después de cada registro.

`pnpm gate` corre tipos, lint, pruebas y E2E. El workflow `.github/workflows/gate.yml` lo repite en GitHub con cada push a `develop`.

## 7. PWA (Hecho)

Instalable en Windows y en el teléfono, con el nombre **"Gestora de Alumnos"** (debajo del ícono, "Gestora"). Funciona siempre con internet (Confirmado).

| Tema | Regla |
| :--- | :--- |
| Qué guarda | Solo la app compilada (`vite-plugin-pwa`), **nunca la API**. `pnpm dev` no tiene service worker |
| Sin conexión | Una pantalla tapa todo sin desmontar nada: lo escrito sigue ahí. "Reintentar" pregunta por `/health` y se rinde a los 8 s |
| Versión nueva | Se busca al volver a la app y **se ofrece, nunca se impone**: recarga solo con "Actualizar", y no si hay algo sin guardar |
| Instalar | "Instalar la app", en el menú: abre el aviso del navegador; en iPhone y iPad muestra los pasos. Ya instalada o sin forma de instalar, no aparece |
| Cabeceras nuevas | El build pone su hash en `index.html` (`<meta name="security-headers">`): sin ese cambio, la app instalada seguiría con las viejas |
| Íconos | Salen de `client/public/icon.svg` con `node scripts/render-icons.mjs` |

**Retirar el service worker** (emergencia): copiar [`retire-sw.js`](../client/src/app/pwa/retire-sw.js) a `client/public/sw.js`, sacar `VitePWA` de `client/vite.config.ts` y desplegar. Borra lo guardado y se da de baja, sin recargar lo abierto.

## 8. Despliegue (Hecho)

| Pieza | Cómo es |
| :--- | :--- |
| Dirección | <https://gestora-alumnos.matuserafini.com> (Confirmado); DNS en Cloudflare |
| Vercel | Proyecto `gestora-alumnos`. Publica solo `production` (Confirmado): `vercel-ignore.mjs` saltea las demás ramas |
| Build | `pnpm build:vercel`: client estático y la API como **una sola función** Node 26, en São Paulo (`gru1`), hasta 30 s |
| Neon | Proyecto `gestora-alumnos`, región São Paulo (`aws-sa-east-1`), Postgres 18 |
| Variables | En Vercel, nunca en el repositorio |
| Cuenta demo fija | `demo@gestora-alumnos.matuserafini.com`; la contraseña no está en el repositorio. Aparte de las demos de §5.6 |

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

`RESEND_API_KEY`, `MAIL_FROM` y `GOOGLE_CLIENT_ID` se cargan a mano en Vercel (ya están cargadas). Una variable nueva vale recién en el despliegue siguiente.

### 8.2. Volver atrás

| Qué falló | Cómo |
| :--- | :--- |
| La app (**Propuesto**, sin probar) | En Vercel, volver al despliegue anterior. No deshace migraciones |
| La app, si el anterior no tiene service worker (ej. el de la fase 5, `50ef6c7`) | **Nunca volver ahí:** quien ya la abrió se quedaría con la versión guardada, porque su `/sw.js` no existe para reemplazarla. Publicar un arreglo, o retirar el service worker (§7) |
| Una migración | Restaurar la rama de backup con `neonctl branches restore`: **pierde lo escrito después**. `migrate-prod` muestra el comando completo si termina bien; si falla, solo el nombre del backup |
