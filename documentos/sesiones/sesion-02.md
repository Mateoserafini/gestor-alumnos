# Sesión 02 — 2026-12-25

**Resultado:** las fases 0 a 4 del [roadmap](../roadmap.md) quedaron construidas y commiteadas en `develop`, en local. Sin push ni publicación.

**Para seguir:** probar la app y contestar los [pendientes](../pendientes.md).

## Qué se hizo

| Commit | Qué |
| :--- | :--- |
| `f322d9c` | Monorepo, base en Docker, esquema y cálculo de la nota final |
| `af2c700` | Sistema de diseño, componentes y encabezado |
| `6d4b4e0` | API de cursos, con orden y archivo |
| `f114cf8` | API de ingreso con sesión rotativa |
| `30c6763` | Arreglo de carreras de sesión |
| `276b160` | API de alumnos y notas, y datos de prueba |
| `3b87280` | Pantallas de ingreso y registro |
| `bac33a0` | Validación de todas las respuestas y endurecimiento |
| `16f5a09` | Panel de cursos, formularios y archivados |
| `abe4a1c` | Límite de fallos de login por email y orden de cursos sin choques |
| `2f05bcd` | Lista de alumnos y panel de notas |
| `b338ae5` | Revisión con `impeccable` y el 1 que espera antes de guardarse |
| `a8d6ead` | Un 0 lento convierte en 10 el 1 recién escrito; prueba intermitente arreglada |
| `59c56e4` | No perder notas al cambiar de alumno ni al salir desde otra pestaña |

Además: esta documentación (roadmap, spec al día, pendientes).

## Tus decisiones

| Tema | En tus palabras |
| :--- | :--- |
| Arrancar | "te doy permiso para que empieces con la fase 0, 1, 2 y 3 y los alumnos igual" |
| Datos de prueba y Neon | "yo voy a ir probando con alumnos inventados [...] desde neón cuando te dé permiso para todo eso" |
| Diseño | "guíate con hallmark [...] y después pasale el revisor de impeccable"; la paleta, "a tu disposición" |
| Seguridad | "Todo tiene que estar validado, perfecto, todo lo que entra, todo lo que sale"; "también cifra las contraseñas" |
| Cuentas | "que cada uno entre con su cuenta y vea solamente lo suyo" |
| Diseño hecho | "está todo aprobado el diseño que implemento" |

La duda sobre si querías restringir el registro quedó resuelta: sigue abierto a cualquiera.

## Decisiones del asistente (revisables)

- "y los alumnos" se leyó como: la fase 4 entra.
- El binario de `impeccable` se anunció con el roadmap y aprobaste las fases que lo usan. No se instaló ningún hook.
- Lo archivado es de solo lectura (**sigue sin tu confirmación**).
- Límites por IP, por email y por cuenta; un solo sucesor por token de sesión ([`spec.md` §5](../spec.md#5-seguridad)).
- Un 1 espera 1 segundo por si es un 10; un 0 lento también vale 10 si el 1 se acaba de escribir en ese casillero.
- Las pruebas de punta a punta usan puertos propios (3101 y 5274).
- La revisión extra del primer commit (riesgo alto) se dejó esperando tu permiso.

## Verificaciones independientes

| Qué encontró | Cómo se resolvió |
| :--- | :--- |
| Renovar la sesión a la vez que se detectaba un reuso dejaba un token vivo | `30c6763` |
| Un token ya rotado creaba sesiones sin límite durante 30 s | `30c6763` |
| El control de origen confiaba en la cabecera `Host` | `30c6763` |
| Un byte nulo en el nombre daba error 500 | `30c6763` |
| Salir con un token rotado dejaba vivo al sucesor | `30c6763` |
| Menores: posiciones repetidas, sin límite por email, huecos en lint y en el control del seed | `abe4a1c` |
| Escribir 10 dejaba guardado un 1 si fallaba el guardado del 10 | `b338ae5` |
| Avisos: sesión vencida sin explicación y datos sin releer al volver a la ventana | `b338ae5` |

El reverificado de la sesión (`30c6763`) no dejó defectos. La verificación final, sobre `2f05bcd`, dio por cumplidos el ingreso, el aislamiento, los alumnos, lo archivado y la privacidad; la carga de notas falló por el caso del 10.

### Reverificación de `b338ae5`

Una corrida del verificador se trabó y se relanzó a pedido tuyo. Confirmó que el 1 suelto quedó arreglado y que la sesión vencida se comporta bien, y encontró tres formas más de perder una nota:

| Qué encontró | Cuándo quedó arreglado |
| :--- | :--- |
| 1 y 0 tecleados en el mismo instante | `59c56e4` |
| Teclas escritas justo después de Av Pág, antes de que llegara el foco | `59c56e4` |
| Salir desde otra pestaña con una nota esperando (ahora el ingreso lo avisa) | `59c56e4` |

**Sin verificación independiente:** las correcciones de `a8d6ead` y `59c56e4` las revisó quien las escribió y el asistente principal (`pnpm gate` completo y 6 de 6 repeticiones de la prueba de 28 alumnos). No hubo una nueva verificación independiente.

## Pruebas cambiadas

`CLAUDE.md` pide anotarlas; quedaron anotadas al cierre, no antes de tocarlas.

| Prueba | Cambio | Por qué |
| :--- | :--- | :--- |
| `session.test.ts` (renovaciones a la vez) | Antes esperaba dos cookies distintas; ahora, la misma | Regla nueva: un solo sucesor |
| Tres pruebas del client (`forms`, `session`, `courses`) | `MemoryRouter` pasó a un router de datos | La protección de cambios sin guardar lo necesita |
| Prueba de registro | La API falsa responde `/courses` | Al entrar, ahora se piden los cursos |
| `students.test.tsx` (el 1 que puede ser un 10) | En `a8d6ead` se quitaron las líneas que decían que un 0 después de un 1 guardado no hace nada | Cambió la regla |
| `client/src/test/setup.ts` | El `<dialog>` simulado mueve y devuelve el foco como un navegador (`a8d6ead`) | Una prueba fallaba de a ratos |

## Fallo del E2E

El primer `pnpm gate` después de `2f05bcd` falló en la etapa E2E y no se guardó la salida. Causa probable, **no demostrada**: un server que había quedado abierto ocupaba los puertos 3001 y 5174. El E2E solo y un segundo `pnpm gate` completo pasaron. Desde `b338ae5` el E2E usa puertos propios.

## Pruebas: totales

| Commit | Vitest (server + shared + client) | E2E | Resultado |
| :--- | :--- | :---: | :--- |
| `2f05bcd` | 706 (400 + 128 + 178) | 8 | `pnpm gate` en verde |
| `b338ae5` | 737 (400 + 128 + 209) | 8 | `pnpm gate` en verde |
| **`59c56e4` (final)** | **758 (400 + 128 + 230)** | **10** | `pnpm gate` en verde |

Desde `b338ae5` no se tocaron server ni shared.

## Hasta dónde se avanzó

Fases 0 a 4 funcionando en local, con la app levantada para que la pruebes con la cuenta demo. **Próximo paso:** tus pruebas y, con tus cuentas y tu permiso, la fase 5.

Antes de publicar falta una verificación independiente de `59c56e4`.

No se probó: un teléfono real, Firefox, Safari, lector de pantalla, ni nada de mails o cuentas externas (todavía no existen).
