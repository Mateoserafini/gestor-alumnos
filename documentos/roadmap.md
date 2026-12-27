# Roadmap — Gestora de Alumnos

La app está **publicada** en <https://gestora-alumnos.matuserafini.com>, con la fase 6 incluida ([sesión 04](./sesiones/sesion-04.md)). Las observaciones, el borrado definitivo y la demo sin registro están construidos; su publicación se anota en la [sesión 05](./sesiones/sesion-05.md). Sigue probarla en aparatos reales y que la use tu tía.

Autorizaste las fases 0 a 6 (Confirmado). La fase 7 es el plan.

| Fase | Qué es | Estado | Qué tiene |
| :---: | :--- | :--- | :--- |
| 0 | Base | Hecha | Monorepo, Postgres en Docker, primera migración, cálculo de la nota final y `pnpm gate` |
| 1 | Diseño | Hecha y aprobada | [`DESIGN.md`](./DESIGN.md), componentes base y encabezado; revisión con `impeccable` |
| 2 | Ingreso | Hecha | Registro, ingreso y salida con email y contraseña; sesión que se renueva sola |
| 3 | Cursos | Hecha | Panel de carpetas, crear, editar, archivar y restaurar |
| 4 | Alumnos y notas | Hecha | Lista con la final de cada núcleo, panel lateral, carga de notas y datos de prueba |
| 5 | Publicar para que la pruebe tu tía | Publicada; el borrado definitivo, construido | Ver abajo |
| 6 | Comodidades | Publicada; sin probar en aparatos reales | Ver abajo |
| 7 | Ajustes | En curso | Lo que salga de tus pruebas y de las de tu tía; empezó con lo de la sesión 05 |

## Fase 5: publicar

| Qué | Estado |
| :--- | :--- |
| Base en Neon, publicación en Vercel y subdominio | Hecho |
| Cuenta demo con datos inventados | Hecho |
| Verificación de email y recuperación de contraseña (Resend) | Encendido; falta ver un mail en una casilla real |
| Ingreso con Google | Hecho; lo probaste |
| Borrado definitivo de lo archivado | Construido (sesión 05) |

## Fase 6: comodidades

| Qué | Estado |
| :--- | :--- |
| Ordenar las carpetas arrastrando | Hecho; con el dedo, sin probar en un teléfono |
| Filtrar por colegio y ciclo lectivo | Hecho |
| Elegir tema claro u oscuro y color principal | Hecho |
| Instalar la app (PWA) en Windows y en el teléfono | Hecho; sin probar en aparatos reales |
| Revisión de Impeccable y de seguridad de toda la app | Hecha, con sus arreglos |
| Cerrar sesión en todos los dispositivos (salió de la auditoría) | Hecho |

## Fase 7: lo que va hasta ahora

| Qué | Estado |
| :--- | :--- |
| Observaciones por alumno (migración `0003`) | Construido |
| "Probar sin registrarte": demos de 24 horas (migración `0004`) | Construido |
| README, capturas y entrada del portafolio | En la sesión 05 |

## Siguiente paso

Lo que tenés que hacer está en [`pendientes.md`](./pendientes.md).
