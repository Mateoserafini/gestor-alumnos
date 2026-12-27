# Gestora de Alumnos

App web (PWA) para que profesoras de secundario lleven sus cursos, alumnos y notas por núcleo.

## Fuentes de verdad: leelas antes de implementar

- `documentos/intent.md`: qué es, alcance, reglas de calificación, experiencia de uso y preguntas abiertas.
- `documentos/spec.md`: stack, datos, API, seguridad, privacidad, pruebas y despliegue.
- `documentos/pendientes.md`: qué falta, bugs y deuda técnica.
- `documentos/roadmap.md`: fases y estado.
- `documentos/DESIGN.md`: diseño visual aprobado; la UI lo sigue.
- `documentos/README.md`: índice.

## Cómo mantener este archivo *(Confirmado)*

- Máximo 100 líneas, lo más corto posible.
- Solo va lo que no está en ninguna otra parte y sin lo cual te equivocarías. Lo específico va a las fuentes de verdad; no se repite acá.
- Los comandos se agregan cuando existan y funcionen.

## Comandos

```text
pnpm install
pnpm db:up        # Postgres en Docker
pnpm db:migrate   # gestor_dev y gestor_test
pnpm db:seed      # rehace la cuenta demo
pnpm dev          # server y client
pnpm test         # Vitest; necesita la base levantada
pnpm e2e          # Playwright
pnpm gate         # typecheck, lint, test y e2e
pnpm --filter server db:generate   # migración nueva tras cambiar el esquema
```

## Producción

Procedimiento y vuelta atrás: `documentos/spec.md` §8. El id del proyecto de Neon (`gestora-alumnos`) sale de `neonctl projects list`; sin `--yes` solo muestran el plan.

```text
node scripts/migrate-prod.mjs --project-id <id> --dry-run   # migraciones pendientes
node scripts/migrate-prod.mjs --project-id <id> --yes       # backup y migrar
node scripts/set-vercel-env.mjs --project-id <id> --yes     # variables en Vercel
node scripts/seed-demo-prod.mjs --project-id <id> --yes     # cuenta demo; lee DEMO_PASSWORD
```

- Las migraciones van a Neon **antes** del push a `production`.
- Nunca vuelvas en Vercel a un despliegue sin service worker (`spec.md` §8.2): las apps ya abiertas quedarían trabadas.

## Al tocar el server

- Toda ruta responde con `endpoint()` y sus esquemas de `shared/`; las de datos se montan detrás de `teacherGuards` (`app.ts`).
- Toda escritura de notas toma primero el curso con `lockCourse` (ya lo hace `writeStudent`).
- Lo que asigna posiciones de cursos toma primero a la profesora (`writePanel`): el orden es profesora y después cursos.

## Preguntar antes que decidir

- Ante una duda o una contradicción (entre documentos o con el código), preguntá; no decidas en silencio.
- **Confirmado** = lo dijo Mateo; **Propuesto** = sin aprobar; **Por definir** = abierto. No presentes una propuesta como decisión suya. Acá es propuesto todo lo que no diga *(Confirmado)*.

## Cuidado

- El repo es **público**: nunca datos reales de alumnos, en ningún archivo ni commit.
- Nunca abras archivos `.env`.

## Pruebas

- `pnpm test` y `pnpm e2e` usan la misma base: nunca los corras a la vez.
- No modifiques, relajes ni saltees una prueba para que pase. Si sigue fallando tras 3 intentos, pará y avisá.
- Única excepción: un cambio de requerimiento, anotado en la sesión antes de tocar la prueba.

## Al cerrar cada sesión *(Confirmado)*

1. Crear o actualizar `documentos/sesiones/sesion-NN.md`: qué se hizo, qué se decidió y hasta dónde se avanzó.
2. Actualizar `documentos/pendientes.md`, incluido lo que no pudiste probar (mail real, teléfono, cuentas externas).
3. Si cambió una decisión, actualizar `intent.md` y/o `spec.md`.

## Ramas *(Confirmado)*

- Trabajá y commiteá en `develop`.
- Probado en local con Docker, pasa a `production` (la que despliega Vercel) y a `main`.
- Nunca commitees directo en `production` ni en `main`.

## Commits

- Sin `Co-Authored-By`, "Generated with…" ni ninguna atribución a una IA en commits ni PRs: el autor es solo el usuario.
- Conventional Commits en inglés, en minúscula, imperativo y sin punto final.
- Alcances: `auth`, `users`, `courses`, `students`, `grades`, `client`, `server`, `shared`, `db`, `e2e`.

## Skills

- En un clon nuevo: `npx skills install -a claude-code` (con `--copy` si fallan los enlaces simbólicos).
- La UI se revisa con `impeccable` *(Confirmado)*; su binario en `~/.impeccable` se aprobó junto con el roadmap.
- No ejecutes instaladores de hooks de ninguna skill (ej. `install-hook.mjs` de `hallmark`) salvo que Mateo lo pida.
- `neon-postgres`: no traigas a mano la cadena de conexión ni la escribas en ningún archivo.
- Excepción: Mateo permitió que un programa la pase de Neon a Vercel sin mostrarla ni guardarla *(Confirmado)*. Los scripts de producción la usan así; corrélos tal cual.
