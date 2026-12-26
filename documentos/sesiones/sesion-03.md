# Sesión 03 — 2026-12-26

**Resultado:** la app está publicada en <https://gestora-alumnos.matuserafini.com>, con una cuenta demo de datos inventados. La verificación por mail, la recuperación de contraseña y Google están construidas, pero **apagadas en producción** hasta que cargues las claves.

**Para seguir:** tus [pendientes](../pendientes.md).

## Qué se hizo y publicó

`develop`, `production` y `main` quedaron en `50ef6c7`.

| Commit | Qué |
| :--- | :--- |
| `85c061e` | Verificación de email, recuperación de contraseña y Google |
| `0cfe43f` | Salida para Vercel, cabeceras, y comandos para migrar, cargar variables y crear la cuenta demo |
| `55a9703` | Verificar pide el link **y** la contraseña, más las correcciones de las auditorías |
| `50ef6c7` | Las cuentas anteriores a la verificación conservan el acceso; un restablecimiento ya no informa error si solo falla la limpieza de intentos fallidos |

Infraestructura: proyecto `gestora-alumnos` en Neon (São Paulo, Postgres 18) y en Vercel. El DNS está en Cloudflare (el `CNAME` te tocaba a vos). Antes de migrar se creó una rama de backup.

## Tus decisiones

| Tema | Decisión |
| :--- | :--- |
| Publicar | "quiero que [...] despliegues todo [...] y también deja subida una cuenta demo para que [...] mi tía [...] lo pueda testear" |
| Antes de publicar | "por favor audita la revisión [...] del logning también [...] quiero que sea bastante seguro y [...] revisar los test y todo eso también hazlo antes de desplegar" |
| Conexión de Neon | "Sí, pasala vos automáticamente": un programa la pasa de Neon a Vercel, sin mostrarla ni guardarla |
| Sin Resend ni Google | Publicar igual, con la cuenta demo, si la auditoría daba bien |
| Repositorio | Sigue público |

## Auditorías

La primera corrida no respondió y se dividió en dos: funcionalidad y pruebas (sobre `abb9996`) e ingreso completo (sobre el código ya terminado). La de funcionalidad se trabó una vez; cambiaste el proveedor del verificador y se relanzó.

### Ingreso: no estaba listo

**Problema grave: apropiación de una cuenta antes de que exista su dueña.** Alguien registraba el mail de otra persona con una contraseña propia. Si la dueña abría el link que le llegaba, la cuenta quedaba verificada con la contraseña y las sesiones del atacante, que después veía lo que ella cargara.

**Arreglo (`55a9703`):** el link solo no verifica; pide además la contraseña de la cuenta. Al verificar, la cuenta recibe un id nuevo y se cierran las sesiones y los links anteriores.

| Otro hallazgo | Arreglo |
| :--- | :--- |
| El tiempo de "olvidé mi contraseña" delataba si la cuenta existe | Responde siempre a los 4 s |
| El nombre (texto libre) viajaba en los mails | Los mails no lo incluyen |
| Con `ana+algo@` se esquivaba el límite de mails | Cuentan como la misma casilla |
| `DEMO_PASSWORD` la heredaban los procesos hijos | Se saca del entorno |
| Cuatro cambios a propósito del código que ninguna prueba detectaba | Pruebas donde valían la pena |
| La cuenta demo de producción | Contraseña larga y al azar, fuera del repositorio |

**Aceptado sin cambios (Propuesto):** un access token sigue sirviendo hasta 15 minutos después de restablecer; el registro dice si un email ya existe (`409`); el límite por email también bloquea a la dueña; el `nonce` de Google se reutiliza con la misma cookie; la cookie no lleva prefijo de nombre.

La reverificación de `55a9703` dio por cumplidos la verificación, la recuperación, Google y el aislamiento: el ingreso podía salir a producción.

### Funcionalidad

Sin problemas que frenaran la publicación. Faltaban dos pruebas y dos arreglos menores, que entraron en `55a9703`. Entre ellos: una nota escrita se guarda aunque la pantalla ya muestre ese valor, porque puede estar atrasada.

## Revisiones nativas

Todas aprobadas:

| Qué se revisó | Miradas |
| :--- | :--- |
| `0cfe43f..55a9703` | Riesgo y confiabilidad |
| Comandos de producción | Riesgo y resiliencia |
| Ingreso, sin las pruebas en un tramo | Riesgo, resiliencia y confiabilidad |

La última pidió una corrección, ya aplicada: las cuentas anteriores a la verificación conservan el acceso (migración `0002`). Sus avisos quedaron en [pendientes](../pendientes.md).

## Pruebas cambiadas

### Por cambio de requerimiento, anotadas antes de tocarlas

| Prueba | Cambio | Por qué |
| :--- | :--- | :--- |
| `env.test.ts` | Producción exige `APP_URL` | De ahí salen los links |
| Esquemas de respuesta, `register-login` y API falsa del client | `user.emailVerified` | El dato ahora sale de la API |
| `hardening-routes.test.ts` | Rutas públicas nuevas, reenvío sin id y guarda de email verificado | Rutas nuevas |
| `forms.test.tsx` del client | El link "olvidé mi contraseña" ahora existe | Función nueva |
| E2E | Registrarse exige abrir el link | Verificación obligatoria |
| `verify-email` en server, shared, client y E2E | Pide link y contraseña; el link solo no verifica | Corrige la apropiación de cuentas |

Ninguna de estas quita una comprobación.

### Fallos del E2E

Las tres causas estaban en las pruebas:

| Causa | Arreglo |
| :--- | :--- |
| Se escribía el email antes de salir de la pantalla anterior | Espera el título del ingreso |
| Un clic antes de que cerrara el panel de crear | Espera que se cierre |
| Seis hashes de contraseña reales a la vez en una máquina ocupada | El server de pruebas usa costo 4; en producción no cambió |

### Otros cambios vistos en los commits

No estaban en el registro previo:

- Las pruebas del client esperan hasta 4 s en vez de 1 s (máquina cargada).
- La prueba E2E larga de alumnos tiene 60 s en vez de 30 s.
- El E2E espera hasta 10 s la respuesta de "olvidé mi contraseña", que ahora tarda 4 s.
- Las profesoras y la app de prueba del server arrancan verificadas, sin mail, sin Google y sin la espera de 4 s.

## Comprobado en producción

Salud de la API, cabeceras, `401` sin sesión, `403`, atributos de la cookie, ingreso con la cuenta demo a 1366 y 390 px de ancho, y una nota guardada y restaurada.

**No se probó:** un teléfono real, ni mails ni Google de verdad.

## Pruebas: totales

En `55a9703`: server 571, shared 138, client 266, comandos 34 y E2E 12 (en 4 de 4 corridas). En `50ef6c7`, lo publicado: server 573, shared 138, client 266, comandos 34 (1011 en total) y E2E 12, en una corrida de `pnpm gate`.

## Hasta dónde se avanzó

Publicada y funcionando con email y contraseña para la cuenta demo. **Crear cuentas, recuperar la contraseña y entrar con Google** esperan `RESEND_API_KEY`, `MAIL_FROM` y `GOOGLE_CLIENT_ID`.
