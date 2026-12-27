# Gestora de Alumnos

Aplicación web para que una profesora de secundario lleve sus cursos, sus alumnos y las notas de cada uno por núcleo, desde la notebook o el celular. La hice para una profesora que trabaja en varios colegios y necesitaba tener todo eso en un solo lugar. Cada cuenta ve solo lo suyo, y se puede instalar como app (PWA).

**App publicada:** <https://gestora-alumnos.matuserafini.com>

Para recorrerla sin crear una cuenta, tocá **Probar sin registrarte** en el ingreso: se abre una demo propia, con cursos, alumnos y notas inventados, que se borra al salir o vence a las 24 horas.

## Capturas

Todos los nombres y las notas son inventados.

| Cursos, tema claro | Cursos, tema oscuro |
| :---: | :---: |
| ![Panel de cursos en tema claro](documentos/capturas/panel-claro.webp) | ![Panel de cursos en tema oscuro](documentos/capturas/panel-oscuro.webp) |

![Lista de un curso con las notas de un alumno abiertas al costado](documentos/capturas/alumno-notas.webp)

| En el celular: cursos | En el celular: un alumno |
| :---: | :---: |
| <img src="documentos/capturas/celular-cursos.webp" alt="Cursos en un teléfono" width="280"> | <img src="documentos/capturas/celular-alumno.webp" alt="Ficha de un alumno en un teléfono" width="280"> |

## Qué hace

- **Cursos** como carpetas, con colegio, materia, año y división, ciclo y turno. Se elige color e ícono, se ordenan arrastrando y se filtran por colegio y ciclo.
- **Alumnos** por curso, con la lista a la vista mientras se editan las notas en un panel al costado (en el teléfono, a pantalla completa).
- **Notas por núcleo:** una evaluación y dos recuperatorios, de 1 a 10 o "Ausente". Vale la mejor. Cada curso define cuántos núcleos tiene (8 por defecto) y con cuánto se aprueba (7 por defecto).
- **Carga con teclado:** flechas, Enter, Av Pág para pasar al alumno siguiente en el mismo casillero.
- **Observaciones** de cada alumno, en un texto largo que no aparece en la lista.
- **Archivar y recuperar** cursos y alumnos. Lo archivado se puede eliminar para siempre, escribiendo el apellido o el año y división para confirmar.
- **Cuentas** con email y contraseña (verificación y recuperación por mail) o con Google.
- **Preferencias:** tema claro u oscuro, color principal y cierre de sesión en todos los dispositivos.

## Stack

React 19 + TypeScript + Tailwind 4 + Vite · Express 5 + TypeScript · PostgreSQL (Docker en local, Neon en producción) con Drizzle ORM · Zod · JWT (access en memoria + refresh en cookie httpOnly) · Vitest + Supertest + Playwright · pnpm workspaces.

| Pieza | Por qué |
| :--- | :--- |
| Zod en `shared/` | El server y el client validan con los mismos esquemas, así no dicen cosas distintas |
| Drizzle | Consultas tipadas y parametrizadas, con migraciones en SQL versionado |
| PostgreSQL | Cursos, alumnos y notas son relacionales, y hacen falta transacciones y bloqueos |
| TanStack Query | Caché de lecturas en memoria, que se vacía al salir o cambiar de cuenta |
| dnd-kit | Ordenar las carpetas con mouse, dedo o teclado |
| Vercel + Neon | La API corre como una sola función, en la misma región que la base (São Paulo) |

## Arquitectura

```mermaid
flowchart LR
  subgraph nav["Navegador"]
    app["App React (PWA)"]
    sw["Service worker: solo archivos de la app"]
  end
  subgraph vercel["Vercel"]
    files["Archivos estáticos"]
    api["API Express (una función, São Paulo)"]
  end
  db[("Neon PostgreSQL")]
  resend["Resend: mails"]
  google["Google Identity Services"]

  app --- sw
  sw -->|"descarga la app"| files
  app -->|"/api/v1, sin caché"| api
  api --> db
  api -->|"verificación y recuperación"| resend
  app -->|"botón de ingreso"| google
  api -->|"claves públicas"| google
```

```text
gestor-alumnos/
├── client/       App React: app/ (rutas, encabezado, PWA), core/ (HTTP, componentes, diseño), features/
├── server/       API Express: core/ (errores, endpoint, middlewares), modules/ (uno por dominio), db/
├── shared/       Esquemas Zod de entrada y salida, y el cálculo de la nota final
├── e2e/          Pruebas en navegador real (Playwright)
├── scripts/      Build para Vercel y comandos de producción
├── documentos/   Intención, especificación, diseño, pendientes y sesiones
└── docker/       Script que crea la base de pruebas
```

### Por qué cada cosa

- **`shared/`** es un paquete aparte (`@gestora/shared`) porque los esquemas y la regla de la nota final los usan los dos lados.
- **`modules/`** junta las rutas, la lógica y las consultas de un mismo tema, con sus pruebas al lado.
- **`e2e/`** está fuera de `client/` y `server/` porque prueba los dos juntos contra la base.
- **`scripts/`** arma lo que se publica y migra la base de producción con un backup antes.

## Decisiones técnicas

**Sesiones que rotan, con un solo sucesor.** Un refresh token robado tiene que notarse, pero dos pestañas o una respuesta cortada repiten el mismo token sin mala intención. Cada renovación lo cambia por un sucesor fijo: repetirlo dentro de los 30 segundos devuelve ese mismo, y después cierra todas las sesiones. El costo es que las renovaciones de una cuenta van de a una, y que un access token ya emitido sigue valiendo hasta 15 minutos.

**Verificar el email pide el link y la contraseña.** Con el link solo, alguien podía registrar el mail de otra persona y esperar a que ella le activara la cuenta con un clic. Ahora, además, hay que saber la contraseña de esa cuenta, y eso suma un paso.

**Zod en lo que entra y en lo que sale.** Las rutas responden con `endpoint()`, que valida body, query y parámetros, y pasa cada respuesta correcta por su esquema. ESLint no deja responder a mano ni leer la entrada sin validar. A cambio hay que declarar cada campo, porque lo que no está en el esquema no sale.

**Notas guardadas casillero por casillero.** Una profesora carga 28 notas seguidas sin mirar si se guardaron, y un "1" puede ser el principio de un "10". Lo pendiente vive por encima de las pantallas, cada alumno y núcleo manda un pedido a la vez (gana el último) y lo que falla queda a la vista con "Reintentar". El costo: lo que no llegó a mandarse está en memoria y se pierde si se cierra el navegador (antes avisa).

**Bloqueos al cambiar los núcleos.** Bajar la cantidad de núcleos mientras otra pestaña carga una nota podía dejar notas en un núcleo que ya no existe. Toda escritura de notas toma primero la fila del curso, igual que ese cambio, así que las escrituras de un mismo curso van de a una.

**Demos que se borran sin cron.** La demo es una cuenta sin credenciales, y la base impide convertirla en una real. Se borra al salir o, ya vencida, de a pocas y con pedidos de otros. Topes: 6 por IP por día, 50 vivas y, en cada una, 600 cambios y 200 kB de texto. El costo: sin visitas, una vencida queda en la base, y desde cinco IP o más se pueden ocupar todas por un día.

**Un service worker que no guarda datos de alumnos.** La app instalada guarda solo sus propios archivos; la API queda afuera. Una versión nueva se ofrece y no se impone, para no recargar con algo a medio escribir. Por eso mismo, sin internet la app no se puede usar.

## Seguridad y privacidad

Los alumnos son menores. Se guarda nombre, apellido, notas y las observaciones que escriba su profesora, y nada más.

- Lo ajeno, lo inexistente y un id mal formado responden el mismo `404`.
- Contraseñas con bcrypt, límites de intentos por IP, cuenta y email, y CSP estricta.
- La API responde con `no-store`, y los logs no llevan nombres, emails ni notas.
- Eliminar para siempre borra de la base al alumno o curso y todo lo que cuelga. Los backups y el historial de restauración de Neon pueden conservar una copia por un tiempo.
- El repositorio es público: no hay datos reales en el código, las pruebas ni las capturas.

El detalle está en la [especificación](documentos/spec.md#5-seguridad).

## Pruebas

| Qué | Herramienta | Comando |
| :--- | :--- | :--- |
| Unitarias y componentes (`shared`, `client`) | Vitest, Testing Library | `pnpm test` |
| Integración de la API contra Postgres real | Vitest, Supertest | `pnpm test` |
| Comandos de producción, con Neon y Vercel falsos | `node --test` | `pnpm test` |
| Recorridos en navegador, a 1440 y 390 px | Playwright (Chromium) | `pnpm e2e` |
| Todo junto, con tipos y lint | | `pnpm gate` |

Son **1373 pruebas** (`shared` 185, `client` 477, `server` 675 y `scripts` 36) y **40 de punta a punta** (2026-12-27, commit `1530856`).

GitHub Actions corre [`gate.yml`](.github/workflows/gate.yml) en cada push a `develop` y en los pull requests a `develop` y `production`: levanta un Postgres 17, instala con el lockfile congelado y Chromium, y corre `pnpm gate`. No publica nada.

## Cómo levantarla en local

Hace falta **Node 26**, **pnpm 12** y **Docker** abierto. No hace falta ningún `.env`: hay valores locales por defecto.

Primera vez:

```bash
pnpm install
pnpm db:up        # Postgres 17 en Docker, puerto 5434
pnpm db:migrate   # crea las tablas en gestor_dev y gestor_test
pnpm db:seed      # cuenta demo local; muestra cómo entrar
pnpm dev
```

La app queda en <http://localhost:5174>. Sin claves de Resend, los links de verificación salen por la consola del server, y sin `GOOGLE_CLIENT_ID` no aparece el botón de Google.

Día a día alcanza con `pnpm db:up` y `pnpm dev`; `pnpm db:migrate` cuando hay migraciones nuevas. Antes de correr las pruebas de punta a punta por primera vez: `pnpm exec playwright install chromium`. `pnpm test` y `pnpm e2e` usan la misma base, así que no van a la vez.

## Ramas y publicación

| Rama | Para qué |
| :--- | :--- |
| `develop` | Acá se trabaja |
| `production` | Recibe `develop` cuando está probado. Es la única que Vercel publica |
| `main` | Se iguala al publicar |

Las migraciones no corren en el despliegue: se aplican a Neon antes del push a `production`, con un script que primero crea una rama de backup. El procedimiento y la vuelta atrás están en la [especificación](documentos/spec.md#8-despliegue-hecho).

## Lo que todavía no está

- Falta que la pruebe en clase la profesora para la que la hice.
- No la probé en un iPhone, un Android ni un Windows reales, ni en Firefox, Safari o con lector de pantalla.
- Falta ver llegar un mail a una casilla real.
- No hay cierre de sesión por inactividad.
- No se rechazan contraseñas filtradas o muy comunes.
- No exporta notas, no importa listas y no comparte cursos entre profesoras.
- Las pruebas usan Postgres 17 y producción usa la 18.

La lista completa está en [pendientes](documentos/pendientes.md).

## Documentación

| Documento | Qué tiene |
| :--- | :--- |
| [Intención y alcance](documentos/intent.md) | Qué es, para quién y las reglas de calificación |
| [Especificación técnica](documentos/spec.md) | Datos, API, seguridad, pruebas y despliegue |
| [Diseño](documentos/DESIGN.md) | Paleta, tipografía y componentes |
| [Roadmap](documentos/roadmap.md) | Fases y estado |
| [Pendientes](documentos/pendientes.md) | Qué falta, avisos abiertos y deuda técnica |
| [Índice](documentos/README.md) | Todos los documentos y las sesiones de trabajo |

## Autor

**Mateo Serafini**, Córdoba, Argentina · [matuserafini.com](https://matuserafini.com) · [GitHub](https://github.com/Mateoserafini)
