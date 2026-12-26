# Sesión 01 — 2026-12-25

**Objetivo:** dejar la documentación inicial del proyecto. Sin código.

> Las sesiones se numeran en orden: `sesion-01`, `sesion-02`, `sesion-03`…

## Qué se hizo

- Se redactaron [`intent.md`](../intent.md), [`spec.md`](../spec.md), [`pendientes.md`](../pendientes.md), el [índice](../README.md) y las reglas de trabajo en [`CLAUDE.md`](../../CLAUDE.md).
- Se reescribió el [`README.md`](../../README.md) de la raíz en UTF-8 (antes se veía mal en GitHub).
- Se creó la rama local `develop` (sin push).
- Se agregó `.gitignore`.
- Se eligieron e instalaron por proyecto 7 skills (tabla en "Skills elegidas").
- Se recortó [`CLAUDE.md`](../../CLAUDE.md): las reglas de dominio, datos, seguridad y despliegue quedan solo en `intent.md` y `spec.md`.
- Se registraron las preguntas abiertas P1 a P14, respondiste dos formularios y se aplicaron las respuestas a los documentos (se sumó P15).

## Decisiones confirmadas (tuyas)

- Gestora de Alumnos: aplicación web, instalable como PWA en Windows y teléfono; notebook primero, sin descuidar mobile.
- Cursos como cards; edición del alumno en la misma pantalla.
- Alumno con nombre, apellido e ID autogenerado que no se muestra.
- 8 núcleos por defecto, cada uno con evaluación y dos recuperatorios; vale la mejor nota.
- Email y contraseña verificados con Resend, login con Google, JWT con cookie `httpOnly`.
- Monorepo con React, Tailwind y TypeScript; base SQL en Neon; Vercel con subdominio propio; pruebas locales con Docker.
- Ramas `develop`, `production` y `main`.
- Documentación viva con sesiones y pendientes; uso de skills.
- `CLAUDE.md` lo más corto posible y sin repetir las fuentes de verdad: ahí va solo lo que la IA no puede saber por otra parte. Dijiste que no supere las 100–150 líneas; se fija **100 como tope**.

## Respuestas de los formularios (confirmadas)

| # | Tema | Respuesta |
| :--- | :--- | :--- |
| P1 | Escala | De 1 a 10, solo enteros |
| P2 | Aprobación de un núcleo | 7 por defecto, se puede cambiar por curso |
| P3 | Nota general del alumno | No hay: solo la de cada núcleo |
| P4 | Recuperatorios tras aprobar | Opcionales, para subir la nota |
| P5 | "Ausente" | Sí |
| P6 | Cantidad de núcleos | 8 por defecto, se puede cambiar por curso |
| P7 | Datos de un curso | Colegio, materia, año y división, ciclo lectivo y turno. Sigue abierto qué pasa al terminar el año |
| P8 | Personalización | Color e ícono de cada card, orden arrastrando, tema claro/oscuro y color principal |
| P10 | Quién crea una cuenta | Cualquiera que entre a la página |
| P11 | Sin internet | No: siempre con internet |
| P12 | Carga de alumnos | Uno por uno, sin importación. Sigue abierto exportar notas |
| P13 | Borrar un curso o alumno | Se archiva y se puede recuperar |
| P14 | Subdominio y nombre | `gestora-alumnos.matuserafini.com`; la app se llama "Gestora de Alumnos" |
| P15 | Bajar núcleos con notas cargadas | No dejar hasta que se borren esas notas |
| — | Edición del alumno | Panel lateral, con la lista visible al lado |
| — | Base técnica | La de `utilities-modular-hub` (Vite + Express + Drizzle) |
| — | Primer commit | Aprobaste hacerlo en `develop` cuando los documentos estén actualizados |

**Para que corrijas si hace falta:** en el primer pedido mencionaste colores de alumnos, pero en el formulario no elegiste "color de cada alumno". Quedan **fuera de la v1**.

**Preguntas abiertas:** P7 (fin del ciclo lectivo), P9 y P12.

## Skills elegidas

| Skill | Origen | Para qué |
| :--- | :--- | :--- |
| `impeccable` | `pbakaus/impeccable` | Revisar y pulir la UI |
| `hallmark` | `nutlope/hallmark` | Diseñar y auditar la UI |
| `vercel-react-best-practices` | `vercel-labs/agent-skills` | React |
| `typescript-advanced-types` | `wshobson/agents` | TypeScript (Microsoft no publica una oficial) |
| `tailwind-design-system` | `wshobson/agents` | Tailwind (Tailwind Labs no publica una oficial) |
| `turborepo` | `vercel/turborepo` | Monorepo, si se adopta Turborepo |
| `neon-postgres` | `neondatabase/agent-skills` | Base de datos en Neon |

## Decisiones del asistente (revisables)

La auditoría de seguridad de la CLI de skills marcó tres:

| Skill | Aviso |
| :--- | :--- |
| `impeccable` | Snyk: medio. Socket: "Critical" en la CLI, bajo en su página de detalle |
| `hallmark` | Snyk: medio |
| `neon-postgres` | Snyk: alto |

**Se mantuvieron** porque los hallazgos describen capacidades, no malware confirmado; pediste `impeccable` y `hallmark` por su nombre; y las tres ya se usan en tu otro proyecto. Los cuidados de uso están en [`CLAUDE.md`](../../CLAUDE.md).

## Supuestos del asistente (a confirmar)

**Lectura del dictado**

| Se escuchó | Se interpretó |
| :--- | :--- |
| "aspect.md" | `spec.md` |
| "cloud.md" | `CLAUDE.md` en la raíz |
| "RedSend" | Resend |
| "Helmark" | Hallmark |
| "Google out" | Google OAuth |
| "docal" | local |
| "hay que descuidar la parte mobile" | **no** hay que descuidarla |

**Propuestas sin aprobar**

- Modelo de datos, rutas, esquema de sesión y medidas de seguridad de `spec.md`.
- En el teléfono, el formulario del alumno ocupa toda la pantalla.
- "Ausente" también en recuperatorios; si todo lo cargado es ausente, se muestra "Ausente".
- Núcleos numerados, sin nombre, de 1 a 20 por curso.
- Del curso son obligatorios colegio, año y división y ciclo lectivo; materia y turno, opcionales. Turnos: mañana, tarde, vespertino, noche.
- Sin borrado definitivo de cursos ni alumnos en la v1.
- Filtros por colegio y ciclo lectivo.
- Postgres local en el puerto 5434.
- Cada cuenta ve solo sus datos.

## Hasta dónde se avanzó y qué sigue

Documentación inicial escrita, pendiente de tu revisión. **Próximo paso:** el diseño visual y, después, armar el monorepo ([`pendientes.md`](../pendientes.md)).
