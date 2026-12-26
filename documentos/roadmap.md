# Roadmap — Gestora de Alumnos

Las fases 0 a 4 están hechas **en local**; no hay nada publicado. Sigue probarlas y, con tus cuentas, la fase 5 para que la pruebe tu tía.

Autorizaste las fases 0 a 4 (Confirmado). Las fases 5 a 7 son el plan: todavía no hay permiso para arrancarlas.

| Fase | Qué es | Estado | Qué tiene |
| :---: | :--- | :--- | :--- |
| 0 | Base | Hecha en local | Monorepo, Postgres en Docker, primera migración, cálculo de la nota final y `pnpm gate` |
| 1 | Diseño | Hecha en local y aprobada | [`DESIGN.md`](./DESIGN.md), componentes base y encabezado; revisión con `impeccable` |
| 2 | Ingreso | Hecha en local | Registro, ingreso y salida con email y contraseña; sesión que se renueva sola |
| 3 | Cursos | Hecha en local | Panel de carpetas, crear, editar, archivar y restaurar |
| 4 | Alumnos y notas | Hecha en local | Lista con la final de cada núcleo, panel lateral, carga de notas y datos de prueba |
| 5 | Publicar para que la pruebe tu tía | Pendiente: necesita tus cuentas | Ver abajo |
| 6 | Comodidades | Pendiente | Ver abajo |
| 7 | Ajustes | Pendiente | Lo que salga de tus pruebas y de las de tu tía |

## Fase 5: publicar

- Verificación de email y recuperación de contraseña (Resend).
- Ingreso con Google.
- Borrado definitivo de datos: decidirlo y resolverlo antes de cargar alumnos reales.
- Base en Neon, publicación en Vercel y subdominio `gestora-alumnos.matuserafini.com`.

## Fase 6: comodidades

- Ordenar las carpetas arrastrando.
- Filtrar por colegio y ciclo lectivo.
- Elegir tema claro u oscuro y color principal.
- Instalar la app (PWA) en Windows y en el teléfono.

El server ya acepta el orden, los filtros y el tema ([`spec.md` §4](./spec.md#4-api)): falta la pantalla.

## Siguiente paso

Lo que tenés que hacer está en [`pendientes.md`](./pendientes.md).
