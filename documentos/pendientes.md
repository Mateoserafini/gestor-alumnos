# Pendientes

Lista viva de lo que está abierto. Se actualiza en cada sesión: lo resuelto **sale de acá** y se anota en la sesión correspondiente de [`sesiones/`](./sesiones/).

Última actualización: sesión 02.

## Para vos (Mateo)

**Ahora: probar la app** (cómo levantarla: [`README.md`](../README.md))

- [ ] Dar tu opinión, en especial sobre:
  - la cantidad de alumnos y el menú de tres puntos en cada carpeta;
  - la carga de notas con teclado;
  - cómo se ve en un teléfono real;
  - Av Pág y Re Pág: en algunas notebooks piden la tecla Fn.
- [ ] Confirmar que lo archivado sea **solo lectura** (hoy lo es, Propuesto).
- [ ] Juzgar si molesta, al cargar notas:
  - con Bloq Num apagado, el 3 y el 9 del teclado numérico actúan como Av Pág y Re Pág;
  - en el último alumno, Av Pág no hace nada y lo que se siga escribiendo pisa ese casillero;
  - abrir un alumno desde la lista no deja el cursor en un casillero de nota.

**Antes de hacer push**

- [ ] Decidir si autorizás la revisión extra (*native review*) que quedó pendiente: el primer commit dio riesgo alto (autenticación y CI). No se sube nada hasta resolverlo.
- [ ] Decidir si el repositorio sigue público o pasa a privado.

**Para la fase 5**

- [ ] Dar permiso para usar Neon y crear el proyecto.
- [ ] Crear el proyecto en Vercel y configurar `gestora-alumnos.matuserafini.com`.
- [ ] Crear el cliente OAuth de Google.
- [ ] Preparar remitente y API key de Resend (revisar si se reutiliza lo del otro proyecto).

**Preguntas abiertas y revisión**

- [ ] Fin del ciclo lectivo, por ejemplo copiar un curso al año siguiente (P7).
- [ ] Si alguna vez se comparte un curso entre profesoras (P9).
- [ ] Si se exportan las notas (P12).
- [ ] Revisar lo marcado **Propuesto** en [`intent.md`](./intent.md), [`spec.md`](./spec.md) y [`CLAUDE.md`](../CLAUDE.md).
- [ ] Validar con la profesora las reglas de notas y el flujo de uso.

## Para el asistente

**Fase 5: publicar**

- [ ] Antes de publicar, verificación independiente de `59c56e4` (últimas correcciones de la carga de notas).
- [ ] Verificación de email y recuperación de contraseña con Resend; exigir email verificado.
- [ ] Ingreso con Google.
- [ ] Neon, Vercel y subdominio; crear la rama `production`.
- [ ] CSP, HSTS y demás cabeceras en los archivos estáticos.
- [ ] Usuario de base con los permisos mínimos.
- [ ] Verificar si el *pooler* de Neon acepta `statement_timeout` como parámetro de arranque (**sin verificar**).
- [ ] Verificar en Vercel que la cookie salga con `Secure`: hoy depende solo de `NODE_ENV=production`.

**Antes de cargar alumnos reales**

- [ ] Decidir el borrado definitivo de datos a pedido (son menores y hoy solo se archiva).

**Decisiones de seguridad**

- [ ] Límite por email: 30 fallos bloquean 15 min también a la dueña. Aceptarlo o cambiarlo, y borrarlo al restablecer la contraseña.
- [ ] Las filas viejas de `rate_limits` no se borran nunca.
- [ ] No se rechazan contraseñas filtradas ni muy comunes.
- [ ] El registro revela si un email ya tiene cuenta (`409 EMAIL_TAKEN`): decidirlo en la fase 5.

**Fase 6: comodidades**

- [ ] Ordenar carpetas arrastrando.
- [ ] Filtros por colegio y ciclo lectivo.
- [ ] Control de tema claro/oscuro y color principal.
- [ ] PWA instalable.

## Bugs conocidos

Ninguno conocido. Las últimas correcciones no tienen verificación independiente ([sesión 02](./sesiones/sesion-02.md)).

## Deuda técnica

- Dos pestañas sobre el mismo casillero: gana la última escritura, sin aviso.
- Las notas sin guardar viven solo en memoria: si se cae el navegador, se pierden.
- Sin probar en Firefox, Safari, un teléfono real ni con lector de pantalla.
- El workflow de GitHub todavía no corrió con este código (no hubo push).
- Falta `PRODUCT.md`, el contexto de producto que usa `impeccable`.
