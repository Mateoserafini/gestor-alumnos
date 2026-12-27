# Pendientes

Lista viva de lo que está abierto. Se actualiza en cada sesión: lo resuelto **sale de acá** y se anota en la sesión correspondiente de [`sesiones/`](./sesiones/).

Última actualización: sesión 05.

## Para vos (Mateo)

### Antes de que tu tía cargue alumnos reales

- [ ] Decirle que los alumnos reales van **en su propia cuenta, nunca en una demo**: la demo se borra al salir o a las 24 horas.
- [ ] Esperar a que esté publicado el borrado definitivo ([sesión 05](./sesiones/sesion-05.md)).
- [ ] Pasarle este consejo sobre las **observaciones** (Propuesto): anotar hechos de la escuela (cómo participa, qué entregó, qué repasar); nada de salud, familia, documento, teléfono ni dirección; y escribir como si el alumno o su familia pudieran leerlo.

### 1. Probar la app instalable en aparatos reales

La fase 6 ya está publicada. Entrá a <https://gestora-alumnos.matuserafini.com> con la cuenta demo.

| Aparato | Cómo instalarla |
| :--- | :--- |
| iPhone o iPad | 1. Abrí la dirección en **Safari**. 2. Tocá **Compartir**. 3. Elegí **Agregar a inicio**. 4. Confirmá. (Ya adentro, el menú de arriba a la derecha → "Instalar la app" muestra los pasos.) |
| Android | 1. Abrí la dirección en **Chrome** y entrá. 2. Menú de arriba a la derecha de la app → **Instalar la app**. 3. Confirmá. Si no aparece, usá el menú ⋮ de Chrome. |
| Windows | 1. Abrí la dirección en **Chrome** o **Edge** y entrá. 2. Menú con tu nombre → **Instalar la app**. 3. Confirmá. |

En cada uno, mirá:

- [ ] El ícono y el nombre ("Gestora" debajo del ícono).
- [ ] Que abra sin la barra del navegador y puedas entrar, también con Google.
- [ ] Que en modo avión diga "Sin conexión" y al volver siga solo.

### 2. Probar y juzgar

- [ ] Ordenar las carpetas **arrastrando con el dedo** (solo se probó emulado).
- [ ] La pantalla de un curso largo en el teléfono (28 alumnos, 20 núcleos): la página queda muy larga.
- [ ] Pasarle la cuenta demo a tu tía y juntar su opinión, sobre todo de las reglas de notas y el flujo de uso.
- [ ] Dar tu opinión:
  - la cantidad de alumnos y el menú de tres puntos en cada carpeta;
  - la carga de notas con teclado;
  - Av Pág y Re Pág: en algunas notebooks piden la tecla Fn.
- [ ] Juzgar si molesta, al cargar notas:
  - con Bloq Num apagado, el 3 y el 9 del teclado numérico actúan como Av Pág y Re Pág;
  - en el último alumno, Av Pág no hace nada y lo que se siga escribiendo pisa ese casillero;
  - abrir un alumno desde la lista no deja el cursor en un casillero de nota.

### 3. Decidir

- [ ] Preguntarle a tu tía si quiere que la sesión se **cierre sola** cuando la app queda sin usar, y después de cuánto. Recomendado: **sí, a los 30 minutos**. Hoy sigue abierta.
- [ ] Más adelante, si se le pone **licencia** al repositorio. Hoy no tiene ninguna.

### 4. Cuentas externas

- [ ] GitHub: cargar la descripción, los temas y la dirección del sitio del repositorio.
- [ ] Portafolio: pegar la [entrada](./portfolio.md) y su imagen, después de publicar.
- [ ] Neon: borrar las ramas `backup-pre-migrate-…` viejas cuando ya no hagan falta. Conservan los datos borrados después, también los eliminados para siempre.

- [ ] Mail: creá una cuenta con una casilla tuya que no hayas usado y mirá si llega, y si cae en spam.
- [ ] Google ya te funcionó. Confirmar que la pantalla de consentimiento esté publicada: si no, quizá solo entren cuentas de prueba.

### 5. Preguntas abiertas y revisión

- [ ] Confirmar que lo archivado sea **solo lectura** (hoy lo es, Propuesto).
- [ ] Fin del ciclo lectivo, por ejemplo copiar un curso al año siguiente (P7).
- [ ] Si alguna vez se comparte un curso entre profesoras (P9).
- [ ] Si se exportan las notas (P12).
- [ ] Revisar lo marcado **Propuesto** en [`intent.md`](./intent.md), [`spec.md`](./spec.md), [`DESIGN.md`](./DESIGN.md), [`CLAUDE.md`](../CLAUDE.md) y las [decisiones de la fase 6](./sesiones/sesion-04.md).

## Para el asistente

**Mail**

- [ ] Ver que lleguen a una casilla real los mails de verificación, de recuperación y de "tu contraseña cambió" (Resend solo aceptó un envío a su dirección de prueba).

**Avisos de las revisiones** (no frenan la publicación)

- [ ] `theme.ts` usa `localStorage` sin protección: si el navegador no lo permite, falla.
- [ ] Después de "Descartar", el foco del teclado cae a la página.
- [ ] Con 5 IP o más todavía se pueden ocupar todas las demos por un día.

- [ ] Una cookie vieja robada puede gastar el cupo de `refresh` o de `logout` de su dueña (aceptado).
- [ ] Una pestaña atrasada de una cuenta puede cerrar la cookie de la otra.
- [ ] Ordenar desde una pestaña atrasada y con filtro pisa el orden hecho en la otra.
- [ ] El log de la limpieza de contadores no lleva el código del error.
- [ ] Google con dominios que no son Gmail: revisar el dato `hd`.
- [ ] Después de salir, el `nonce` de Google puede quedar viejo.
- [ ] Si falla un envío, el link anterior queda inválido; y el registro no avisa que el mail no salió.
- [ ] Una caída de las claves de Google se ve como una credencial mala.
- [ ] En los comandos de producción, el `stderr` tapa que se venció el tiempo.
- [ ] El comando para restaurar el backup se muestra solo si la migración termina bien.
- [ ] Falta una prueba del client: verificar con otra profesora ya ingresada.
- [ ] El nombre que escribió un atacante sobrevive al restablecer la contraseña.
- [ ] `pnpm audit` avisa sobre dependencias que solo se usan al compilar (aceptado).

**Base y publicación**

- [ ] Poner un tope de consulta del lado del server en Neon (el *pooler* rechaza `statement_timeout` al conectar).
- [ ] Usuario de base con los permisos mínimos.
- [ ] `/_diseno` en producción responde la página normal de la app (sin contenido del muestrario).
- [ ] Revisar el resultado del workflow de GitHub: no quedó anotado.

**Seguridad**

- [ ] No se rechazan contraseñas filtradas ni muy comunes.

## Bugs conocidos

Ninguno conocido.

## Deuda técnica

- Dos pestañas sobre el mismo casillero: gana la última escritura, sin aviso.
- Las notas sin guardar viven solo en memoria: si se cae el navegador, se pierden.
- Sin probar en Firefox, Safari, un teléfono real ni con lector de pantalla.
- Las demos vencidas de las que nadie salió se borran de a 5 cuando hay pedidos: sin visitas, quedan en la base más de 24 horas.
- Las pruebas usan Postgres 17 y producción usa la 18.
- Falta `PRODUCT.md`, el contexto de producto que usa `impeccable`.
