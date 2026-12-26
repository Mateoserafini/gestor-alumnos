# Roadmap — Gestora de Alumnos

La app está **publicada** en <https://gestora-alumnos.matuserafini.com>. Sigue encender mail y Google con tus claves, y que la pruebe tu tía.

Autorizaste las fases 0 a 5 (Confirmado). Las fases 6 y 7 son el plan: todavía no hay permiso para arrancarlas.

| Fase | Qué es | Estado | Qué tiene |
| :---: | :--- | :--- | :--- |
| 0 | Base | Hecha | Monorepo, Postgres en Docker, primera migración, cálculo de la nota final y `pnpm gate` |
| 1 | Diseño | Hecha y aprobada | [`DESIGN.md`](./DESIGN.md), componentes base y encabezado; revisión con `impeccable` |
| 2 | Ingreso | Hecha | Registro, ingreso y salida con email y contraseña; sesión que se renueva sola |
| 3 | Cursos | Hecha | Panel de carpetas, crear, editar, archivar y restaurar |
| 4 | Alumnos y notas | Hecha | Lista con la final de cada núcleo, panel lateral, carga de notas y datos de prueba |
| 5 | Publicar para que la pruebe tu tía | Publicada; mail y Google esperan las claves | Ver abajo |
| 6 | Comodidades | Pendiente | Ver abajo |
| 7 | Ajustes | Pendiente | Lo que salga de tus pruebas y de las de tu tía |

## Fase 5: publicar

| Qué | Estado |
| :--- | :--- |
| Base en Neon, publicación en Vercel y subdominio | Hecho |
| Cuenta demo con datos inventados | Hecho |
| Verificación de email y recuperación de contraseña (Resend) | Construido; espera `RESEND_API_KEY` y `MAIL_FROM` |
| Ingreso con Google | Construido; espera `GOOGLE_CLIENT_ID` |
| Borrado definitivo de datos | Sin decidir; antes de cargar alumnos reales |

## Fase 6: comodidades

- Ordenar las carpetas arrastrando.
- Filtrar por colegio y ciclo lectivo.
- Elegir tema claro u oscuro y color principal.
- Instalar la app (PWA) en Windows y en el teléfono.

El server ya acepta el orden, los filtros y el tema ([`spec.md` §4](./spec.md#4-api)): falta la pantalla.

## Siguiente paso

Lo que tenés que hacer está en [`pendientes.md`](./pendientes.md).
