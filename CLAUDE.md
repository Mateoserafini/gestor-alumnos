# Proyecto: Gestora de Alumnos

Aplicación web (PWA) para que una profesora de secundario gestione cursos, alumnos y notas por núcleo. Notebook primero, mobile cómodo. Cuentas con email o Google.

## Fuentes de verdad

Leelas antes de implementar; no las repitas acá.

- `documentos/intent.md`: visión, alcance, reglas de calificación y preguntas abiertas.
- `documentos/spec.md`: stack, datos, API, seguridad, pruebas y despliegue.
- `documentos/pendientes.md`: qué falta.

## Estado

Etapa de **documentación**: no hay código. Los comandos (dev, test, lint, migraciones) se agregan acá cuando existan y funcionen.

En los documentos, **Confirmado** = lo dijo Mateo; **Propuesto** = sin aprobar; **Por definir** = abierto. En este archivo, las reglas son propuestas salvo las marcadas *(Confirmado)*.

## Preguntar antes que decidir

- Ante una duda de producto o una contradicción entre documentos (o con el código), **preguntá**; no decidas en silencio.
- No presentes una propuesta como decisión de Mateo ni inventes reglas de calificación.

## Reglas del dominio

- 8 núcleos por defecto, configurable por curso *(Confirmado)*; cada uno con evaluación y dos recuperatorios *(Confirmado)*. Para bajar la cantidad hay que borrar antes las notas de los que se quitan *(Confirmado)*.
- Notas de 1 a 10, solo enteros; el núcleo se aprueba con 7 por defecto, configurable por curso *(Confirmado)*.
- Aprobada la evaluación, los recuperatorios quedan opcionales *(Confirmado)*.
- La nota final del núcleo es la mejor de las tres *(Confirmado)*; se calcula, nunca se guarda.
- Se puede marcar "Ausente" *(Confirmado)*. Ausente y vacío se ignoran: no son cero.
- No hay nota general del alumno *(Confirmado)*.
- Cursos y alumnos no se borran: se archivan y se pueden recuperar *(Confirmado)*.
- El ID del alumno es autogenerado y no se muestra *(Confirmado)*.
- El alumno se edita en la misma pantalla, nunca en otra pestaña; en notebook, en un panel lateral *(Confirmado)*.

## Seguridad y privacidad

- `userId` sale solo del JWT verificado, nunca del body o la query.
- Toda consulta se limita a la profesora autenticada; un recurso ajeno responde 404.
- Validar con Zod body, query, params, env y respuestas externas.
- Backend stateless: sin estado en memoria ni cron propios.
- Refresh token solo en cookie `httpOnly` *(Confirmado)*; access token solo en memoria.
- Secretos solo en variables de entorno. Nunca leer ni versionar archivos `.env`.
- Logs sin datos personales, notas ni tokens.
- Los alumnos son menores: guardar lo mínimo.
- El repo es **público**: nunca datos reales de alumnos en código, pruebas, seeds, capturas ni documentos.

## Código

- Monorepo *(Confirmado)*: `client/`, `server/`, `shared/`.
- TypeScript `strict`, sin `any` para salir del paso.
- Identificadores en inglés; interfaz y documentación en español.
- La lógica compartida (esquemas, cálculo de notas) vive en `shared/`, en un solo lugar.
- Cambios chicos: no sumar nada que no se haya pedido.

## Pruebas

- Base local en Docker *(Confirmado)*, puerto 5434.
- Toda regla nueva lleva su prueba.
- No se modifican, relajan ni saltean pruebas para que pasen: se corrige el código. Si fallan tras 3 intentos, parar y avisar.
- Única excepción: un cambio de requerimiento, anotado en la sesión antes de tocar la prueba.
- Un trabajo no está terminado sin las pruebas pasando.
- Lo que no puedas probar vos (mail real, teléfono real, cuentas externas) va a `documentos/pendientes.md`.

## Documentación viva *(Confirmado)*

Al cerrar cada sesión:

1. Crear o actualizar `documentos/sesiones/sesion-NN.md` (`sesion-01`, `sesion-02`…): qué se hizo, qué se decidió y hasta dónde se avanzó.
2. Actualizar `documentos/pendientes.md`: pruebas manuales, bugs, módulos sin hacer y deuda técnica.
3. Si una decisión cambia el producto, actualizar `intent.md` y/o `spec.md`.

## Ramas y publicación *(Confirmado)*

| Rama | Uso |
| :--- | :--- |
| `develop` | Todo el trabajo y los commits |
| `production` | Lo que Vercel despliega |
| `main` | Recibe lo mismo que `production` |

- Cuando `develop` está probado en local con Docker, pasa a `production` y a `main`.
- **Nunca commitear directo en `production` ni en `main`.**
- Antes de publicar: aplicar migraciones a Neon y cargar en Vercel las variables nuevas (propuesto).
- La rama `production` todavía no existe.

## Commits

- Nunca agregar `Co-Authored-By`, "Generated with Claude Code" ni ninguna atribución a una IA en commits ni PRs. El autor es solo el usuario.
- Conventional Commits: `tipo(alcance opcional): descripción`, en inglés, minúscula, imperativo, sin punto final. Una línea para cambios chicos; para grandes, línea en blanco y el porqué. Cambio incompatible: `tipo(alcance)!:`.
- Tipos: `feat`, `fix`, `docs`, `refactor`, `test`, `chore`, `build`, `perf`, `style`, `ci`.
- Alcances: `auth`, `users`, `courses`, `students`, `grades`, `client`, `server`, `shared`, `db`, `e2e`.
- Ejemplo: `feat(grades): compute best score per nucleus`.

## Skills *(Confirmado el uso de skills)*

Se instalan por proyecto en `.claude/skills/` y `.agents/skills/` (ignoradas por git). `skills-lock.json` se versiona; en un clon nuevo se restauran con `npx skills install -a claude-code` (agregar `--copy` si fallan los enlaces simbólicos).

| Skill | Origen | Cuándo usarla y cuidados (Propuesto) |
| :--- | :--- | :--- |
| `impeccable` | `pbakaus/impeccable` | Revisar y pulir la UI. En el primer uso descarga un binario en `~/.impeccable`: **preguntar antes** |
| `hallmark` | `nutlope/hallmark` | Diseñar y auditar la UI |
| `vercel-react-best-practices` | `vercel-labs/agent-skills` | Componentes React. Con Vite, saltear las reglas solo de Next.js |
| `typescript-advanced-types` | `wshobson/agents` (no hay skill oficial de Microsoft) | Modelar tipos complejos |
| `tailwind-design-system` | `wshobson/agents` (no hay skill oficial de Tailwind Labs) | Tokens y componentes. No sumar librerías solo porque sus ejemplos las usan |
| `turborepo` | `vercel/turborepo` | Tareas del monorepo; solo sirve con `turbo` instalado |
| `neon-postgres` | `neondatabase/agent-skills` | Neon y base de datos. **No** dejar que traiga la cadena de conexión ni la escriba en `.env`: ese secreto lo carga Mateo |

**Hooks (Propuesto):** no ejecutar los instaladores de hooks que traen las skills (`install-hook.mjs` de `hallmark`, hooks de `impeccable`) salvo que Mateo lo pida.
