# Pendientes

Lista viva de lo que está abierto. Se actualiza en cada sesión: lo resuelto **sale de acá** y se anota en la sesión correspondiente de [`sesiones/`](./sesiones/).

Última actualización: sesión 03.

## Para vos (Mateo)

**Ahora: encender mail y Google** (hoy no se pueden crear cuentas ni recuperar la contraseña)

- [ ] En Vercel, entorno **Production**, cargar `RESEND_API_KEY`, `MAIL_FROM` y `GOOGLE_CLIENT_ID`.
- [ ] Volver a publicar (*redeploy*): las variables nuevas valen recién ahí.
- [ ] En Google, agregar el origen autorizado `https://gestora-alumnos.matuserafini.com`.
- [ ] En Google, publicar la pantalla de consentimiento.

**Después: probar** <https://gestora-alumnos.matuserafini.com>

- [ ] En un teléfono real.
- [ ] Pasarle la cuenta demo a tu tía y juntar su opinión, sobre todo de las reglas de notas y el flujo de uso.
- [ ] Dar tu opinión:
  - la cantidad de alumnos y el menú de tres puntos en cada carpeta;
  - la carga de notas con teclado;
  - Av Pág y Re Pág: en algunas notebooks piden la tecla Fn.
- [ ] Juzgar si molesta, al cargar notas:
  - con Bloq Num apagado, el 3 y el 9 del teclado numérico actúan como Av Pág y Re Pág;
  - en el último alumno, Av Pág no hace nada y lo que se siga escribiendo pisa ese casillero;
  - abrir un alumno desde la lista no deja el cursor en un casillero de nota.

**Antes de cargar alumnos reales**

- [ ] **No cargar alumnos reales** hasta decidir el borrado definitivo de datos (son menores y hoy solo se archiva).

**Preguntas abiertas y revisión**

- [ ] Confirmar que lo archivado sea **solo lectura** (hoy lo es, Propuesto).
- [ ] Fin del ciclo lectivo, por ejemplo copiar un curso al año siguiente (P7).
- [ ] Si alguna vez se comparte un curso entre profesoras (P9).
- [ ] Si se exportan las notas (P12).
- [ ] Revisar lo marcado **Propuesto** en [`intent.md`](./intent.md), [`spec.md`](./spec.md) y [`CLAUDE.md`](../CLAUDE.md).

## Para el asistente

**Cuando estén las claves**

- [ ] Probar un mail real de verificación y de recuperación (Resend).
- [ ] Probar el ingreso con Google real.

**Avisos de las revisiones** (no frenaron la publicación)

- [ ] Google con dominios que no son Gmail: revisar el dato `hd`.
- [ ] Después de salir, el `nonce` de Google puede quedar viejo.
- [ ] Si falla un envío, el link anterior queda inválido; y el registro no avisa que el mail no salió.
- [ ] Una caída de las claves de Google se ve como una credencial mala.
- [ ] En los comandos de producción, el `stderr` tapa que se venció el tiempo.
- [ ] El comando para restaurar el backup se muestra solo si la migración termina bien.
- [ ] Falta una prueba del client: verificar con otra profesora ya ingresada.
- [ ] El nombre que escribió un atacante sobrevive al restablecer la contraseña.

**Base y publicación**

- [ ] Poner un tope de consulta del lado del server en Neon (el *pooler* rechaza `statement_timeout` al conectar).
- [ ] Usuario de base con los permisos mínimos.
- [ ] `/_diseno` en producción responde la página normal de la app (sin contenido del muestrario).
- [ ] Revisar el resultado del workflow de GitHub: no quedó anotado.

**Seguridad**

- [ ] Las filas viejas de `rate_limits` no se borran nunca.
- [ ] No se rechazan contraseñas filtradas ni muy comunes.

**Fase 6: comodidades**

- [ ] Ordenar carpetas arrastrando.
- [ ] Filtros por colegio y ciclo lectivo.
- [ ] Control de tema claro/oscuro y color principal.
- [ ] PWA instalable.

## Bugs conocidos

Ninguno conocido.

## Deuda técnica

- Dos pestañas sobre el mismo casillero: gana la última escritura, sin aviso.
- Las notas sin guardar viven solo en memoria: si se cae el navegador, se pierden.
- Sin probar en Firefox, Safari, un teléfono real ni con lector de pantalla.
- Las pruebas usan Postgres 17 y producción usa la 18.
- Falta `PRODUCT.md`, el contexto de producto que usa `impeccable`.
