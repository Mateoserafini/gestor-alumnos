# Sesión 05 — 2026-12-27

**Resultado:** en `develop` están las **observaciones** por alumno, el **borrado definitivo** de lo archivado y **"Probar sin registrarte"**, más la presentación del repositorio.

**Publicación:** 2026-12-27, commit `1530856`

## Tus pedidos

> "agregarle también a cada alumno una parte donde se pueden agregar observaciones. No hace falta que se pueda ver en la pantalla cuando se listan los alumnos y las notas, pero sí que se pueda ver cuando vos entras al perfil del alumno [...] que sea un área de texto larga eso, y esa área de texto se puede editar, modificar y todas las cosas"

> "revisa mis otros repositorios mires la documentación, cómo está todo aclarado, corregido explicado, tecnologías [...] quiero dejarlos así bien profesionales [...] y que todo súper bien acomodado y lindo para un recluter"

> "primero lo archivas y después lo puedes borrar definitivamente [...] Espero que pida confirmación, que no sea un solo botón de eliminar y nada más que pida confirmación y que se note que pida una confirmación, que no haya un miscle"

> "pon un botón de ahí, probarse y registrarse, que sería como una cuenta demo para ver alumnos y todo eso [...] El cierre automático ese por ahora no sé exactamente, tendría que preguntarle a mi tía [...] Y licencia por ahora dejala sin nada"

## Qué se construyó

| Commit | Qué |
| :--- | :--- |
| `a62ae0a` | Observaciones por alumno: columna nueva (migración `0003`), API y recuadro en el panel |
| `a9b2394` | Eliminar para siempre alumnos y cursos archivados, con confirmación escrita |
| `6c4c5bf` | "Probar sin registrarte": demos de 24 horas con datos inventados (migración `0004`) |
| `1530856` | Topes de las demos, reintento del borrado, "atrás" del navegador, reintento al volver la conexión y emoji compuestos en las observaciones |

Con `1530856`, salir de una demo la borra, el peor caso de lo que ocupan todas baja a unos 32 MB (medido) y el ingreso dice qué es la app.

Las reglas quedaron en [spec](../spec.md), [intent](../intent.md) y [DESIGN](../DESIGN.md). Además se reescribió el [README](../../README.md) y se preparó la [entrada del portafolio](../portfolio.md), mirando tus otros repositorios.

## Decisiones

| Tema | Decisión | Estado |
| :--- | :--- | :--- |
| Observaciones | Texto largo que se ve al abrir el alumno, no en la lista | Confirmado |
| Observaciones | Hasta 5000 caracteres, se guardan con "Guardar" y son de solo lectura en lo archivado | Propuesto |
| Borrado | Solo lo archivado, con una confirmación que no se pueda completar sin querer | Confirmado |
| Borrado | Se escribe el apellido, o el año y división; `°` y `º` valen lo mismo | Propuesto |
| Demo | Cada visitante tiene la suya, con datos inventados, y vence a las 24 horas | Confirmado |
| Demo | 6 por IP cada 24 horas, 50 vivas, 600 cambios y 200 kB de texto cada una, 2 creaciones a la vez por instancia; salir la borra y las vencidas se borran sin cron | Propuesto |
| Licencia | Por ahora ninguna | Confirmado |
| Bloqueo automático | No se construye hasta que le preguntes a tu tía | Confirmado |

## Verificación y revisiones

| Qué | Resultado |
| :--- | :--- |
| Revisiones nativas de observaciones, borrado definitivo y demos | Aprobadas |
| Verificación independiente de `6c4c5bf` | Se puede publicar. Las migraciones se probaron con el server publicado andando |
| Avisos de esa verificación | Arreglados en `1530856` |

## Pruebas cambiadas

Cambios a pruebas que ya existían, sacados de `git show` de cada commit. Los de límites de `1530856` cambian lo esperado porque cambió el requerimiento; ninguno quita una comprobación. Lo demás son pruebas nuevas.

| Commit | Prueba | Cambio | Por qué |
| :--- | :--- | :--- | :--- |
| `a62ae0a` | `students.test.tsx` (client) | La API falsa devuelve `observations` al pedir un alumno solo | La respuesta de un alumno lleva el campo nuevo |
| `a62ae0a` | `students.test.ts` (server) | Al comparar `GET` de un alumno se suma o se separa `observations` | La lista, archivar y restaurar no lo mandan |
| `a62ae0a` | `contracts.test.ts` | `GET` y `PATCH` de un alumno se validan con `studentDetailResponseSchema` | Esquema nuevo |
| `a62ae0a` | `teaching.ts` (ayudante) | `getStudentAs` devuelve `StudentDetail` | El mismo cambio de tipo |
| `a62ae0a` | `seed-demo.test.ts` | La comparación de datos incluye `observations` | La demo trae observaciones |
| `a9b2394` | `hardening-routes.test.ts` | En las dos rutas `DELETE` de curso y alumno, lo propio responde `204` o `409` | Rutas nuevas; las demás siguen esperando `200`, `201` o `409` |
| `6c4c5bf` | `hardening-routes.test.ts` | Suma `POST /auth/demo` a las rutas públicas y el tope de cambios a los middlewares | Ruta y middleware nuevos |
| `1530856` | `demo.test.ts` (server) | Los topes pasan de 4 por hora a 6 por día por IP y de 100 a 50 vivas | Límites nuevos |
| `1530856` | `demo.test.ts` (server) | El log de un borrado que falla lleva el código del error, sin valores | Antes solo llevaba el evento |
| `1530856` | `hardening-routes.test.ts` | Suma `demoTextLimit` a la lista de middlewares | Tope de texto nuevo |
| `1530856` | `students.test.tsx` | Mensaje nuevo al vencer la sesión o cerrarla desde otra pestaña | Ahora también cuenta un borrador de observaciones |
| `1530856` | `e2e/courses.spec.ts` | El recorrido de eliminar un curso suma perder la respuesta, "atrás" y reintentar | Casos arreglados |

## Pruebas: totales

En `1530856`: shared 185, client 477, server 675 y scripts 36 (**1373**), más **40** de punta a punta.

## Hasta dónde se avanzó

Se aplicaron las migraciones `0003` y `0004` a Neon, con rama de backup, y después se publicó `1530856` en `production` y `main`.

En el sitio real se comprobó:

- "Probar sin registrarte" abre la demo en 1,2 a 1,4 segundos desde el clic, con 5 cursos a la vista.
- Una observación con salto de línea y emoji se guarda y sigue después de recargar.
- Un alumno archivado se elimina solo al escribir el apellido; antes, el botón está apagado.
- Salir de la demo vuelve al ingreso, y la cuenta demo fija sigue entrando y no vence.

También se completó la ficha de GitHub (descripción, sitio y temas). Quedan para la próxima: lo que opine la profesora y pegar en el portfolio lo de `documentos/portfolio.md`.
