# Intent — Gestora de Alumnos

Aplicación web para que una profesora de secundario organice sus cursos, sus alumnos y las notas de cada uno, desde la notebook o el celular.

> **Estado:** publicada en <https://gestora-alumnos.matuserafini.com> (fases 0 a 6, con orden, filtros, tema y app instalable). Observaciones, borrado definitivo y demo sin registro están construidos; su publicación se anota en la [sesión 05](./sesiones/sesion-05.md). Mail y Google están encendidos; falta ver un mail en una casilla real. Qué está y qué falta: [`roadmap.md`](./roadmap.md).
> **Cómo leer:** **Confirmado** = lo dijiste vos · **Propuesto** = recomendación todavía sin aprobar · **Por definir** = pregunta abierta, con su número (P7, P9…), al final.

## 1. Para quién y qué problema resuelve

| Tema | Detalle | Estado |
| :--- | :--- | :--- |
| Usuaria principal | Una profesora de secundario, conocida tuya, que trabaja en varios colegios | Confirmado |
| Otras usuarias | Otras profesoras, si les sirve | Confirmado |
| Datos de cada usuaria | Cada cuenta ve solo sus cursos, alumnos y notas | Confirmado |
| Problema | Agendar alumnos por curso y llevar sus notas por núcleo, con evaluación y recuperatorios, en un solo lugar | Confirmado |

## 2. Cómo se usa

1. Entra con email y contraseña, o con su cuenta de Google (Confirmado).
2. Ve su panel: los cursos como **cartas (cards)** y un botón **"Crear curso"** (Confirmado). Sin cursos, el panel vacío la invita a crear el primero (Propuesto).
3. Entra a un curso y ve la **lista de alumnos** (Confirmado).
4. Toca un alumno y edita sus datos y notas en un **panel lateral, con la lista visible al lado**, nunca en otra pestaña (Confirmado). En el teléfono el formulario ocupa toda la pantalla (Propuesto).
5. En ese mismo panel escribe las **observaciones** del alumno (Confirmado).

Quien quiera mirar sin crear una cuenta toca **"Probar sin registrarte"** y entra a una demo propia (Confirmado).

## 3. Alcance de la v1

| Área | Incluye | Estado |
| :--- | :--- | :--- |
| Cuentas | Email y contraseña con verificación por mail (Resend); login con Google | Confirmado |
| Cuentas | Puede crear una cuenta cualquiera que entre a la página | Confirmado |
| Cuentas | Recuperar la contraseña por mail | Propuesto |
| Cursos | Crear curso, verlos como cards, entrar a cada uno | Confirmado |
| Cursos | Datos: colegio, materia, año y división (ej. 3° B), ciclo lectivo (ej. 2027) y turno | Confirmado |
| Cursos | Cambiar por curso la cantidad de núcleos y la nota de aprobación | Confirmado |
| Cursos | Editar los datos de un curso | Propuesto |
| Alumnos | Cargar **uno por uno** y editar nombre y apellido; el ID es automático y no se muestra | Confirmado |
| Archivo | Al borrar un curso o un alumno, **se archiva y se puede recuperar** | Confirmado |
| Borrado definitivo | Solo de lo archivado: "primero lo archivas y después lo puedes borrar definitivamente" | Confirmado |
| Borrado definitivo | Pide una confirmación que no se pueda completar sin querer | Confirmado |
| Borrado definitivo | Se confirma escribiendo el apellido, o el año y división | Propuesto |
| Observaciones | Un texto largo por alumno, que se puede editar. Se ve al abrir el alumno y no en la lista | Confirmado |
| Observaciones | Hasta 5000 caracteres; se guardan con "Guardar" | Propuesto |
| Demo | "Probar sin registrarte": cada visitante tiene la suya, con datos inventados, y se borra sola a las 24 horas | Confirmado |
| Demo | Salir de la demo la borra en el acto | Propuesto |
| Demo | Topes: 6 por IP cada 24 horas, 50 a la vez y, en cada una, 600 cambios y 200 kB de texto | Propuesto |
| Notas | Por núcleo: evaluación y dos recuperatorios, con opción de marcar "Ausente" | Confirmado |
| Personalización | Color e ícono de cada card; orden de las cards arrastrando | Confirmado |
| Personalización | Tema general de la app: claro u oscuro y color principal | Confirmado |
| Filtros | Filtrar por curso | Confirmado |
| Filtros | Filtrar las cards por colegio y por ciclo lectivo | Confirmado |
| PWA | Instalable en Windows y en el teléfono, con el nombre "Gestora de Alumnos" | Confirmado |
| Conexión | Funciona siempre con internet | Confirmado |

## 4. Cómo se califica

**Confirmado:**

- Las notas van **de 1 a 10, solo enteros**.
- Un núcleo se **aprueba con 7 por defecto**, y esa nota se puede cambiar por curso.
- Cada curso tiene **8 núcleos por defecto**, y la cantidad se puede cambiar por curso.
- Para **bajar la cantidad de núcleos**, primero hay que borrar las notas cargadas en los que se quitan.
- Cada núcleo tiene **una evaluación** y **dos recuperatorios**.
- Si aprobó la evaluación, los recuperatorios **quedan opcionales**, por si quiere subir la nota.
- La **nota final del núcleo es la mejor** de las tres.
- Se puede marcar **"Ausente"** en una evaluación.
- **No hay nota general** del alumno: solo la de cada núcleo.

**Propuesto:**

- La nota final se calcula sola (no se carga a mano).
- Si se cambia la nota de aprobación de un curso, los resultados ya cargados se recalculan.
- "Ausente" también se puede marcar en un recuperatorio.
- Un casillero vacío o "Ausente" no cuenta como cero: se ignora.
- Sin nada cargado, el núcleo queda "sin nota"; si todo lo cargado es "Ausente", se muestra "Ausente".
- Los núcleos se identifican por número, sin nombre.
- La cantidad por curso puede ir de 1 a 20.

**Ejemplo con el 7 por defecto** (alumnos ficticios). Como vale la mejor nota, un recuperatorio nunca baja la final.

| Caso | Evaluación | Recup. 1 | Recup. 2 | Final del núcleo | Resultado |
| :--- | :---: | :---: | :---: | :---: | :--- |
| Aprueba de una | 8 | — | — | **8** | Aprobado |
| Aprueba y sube la nota | 7 | 9 | — | **9** | Aprobado |
| Aprueba en el recuperatorio | 4 | 7 | — | **7** | Aprobado |
| No aprueba tras las tres | 3 | 5 | 6 | **6** | No aprobado |
| Ausente y después aprueba | Ausente | 8 | — | **8** | Aprobado |
| Nada cargado | — | — | — | sin nota | — |

## 5. Principios de experiencia

| Principio | Estado |
| :--- | :--- |
| Primero la notebook: ahí es donde la va a usar | Confirmado |
| Vista mobile cómoda: no hace falta que sea lo principal, pero no se descuida | Confirmado |
| Editar sin salir de la pantalla ni abrir pestañas | Confirmado |
| En notebook, panel lateral con la lista visible al lado | Confirmado |
| En el teléfono, el formulario ocupa la pantalla | Propuesto |
| Cargar una nota con la menor cantidad posible de clics, también con teclado | Propuesto |
| Guardar solo los datos necesarios de los alumnos (son menores): nombre, apellido, notas y observaciones | Propuesto |
| Diseño visual: [`DESIGN.md`](./DESIGN.md) | Confirmado |

### Seguridad

**Confirmado:** los datos son privados y se valida y protege todo el sistema. En tus palabras: "Todo tiene que estar validado, perfecto, todo lo que entra, todo lo que sale", "que no haya SQL Injections" y "también cifra las contraseñas". La validación es con Zod. Cómo se cumple: [`spec.md` §5](./spec.md#5-seguridad).

## 6. Fuera de la v1

| Qué no entra | Estado |
| :--- | :--- |
| Nota general del alumno | Confirmado |
| Carga sin conexión | Confirmado |
| Importar listas de alumnos (se cargan uno por uno) | Confirmado |
| Color por alumno (lo mencionaste al principio y no lo elegiste en el formulario) | Propuesto |
| Exportar notas | Propuesto (P12) |
| Cursos compartidos entre profesoras | Propuesto (P9) |
| Acceso para alumnos o familias | Propuesto |
| Asistencia a clase, boletines o mensajería | Propuesto |

## 7. Preguntas abiertas

Los números no se reutilizan: los que faltan ya se respondieron ([sesión 01](./sesiones/sesion-01.md)).

| # | Pregunta | Mientras tanto se asume (Propuesto) | Afecta |
| :--- | :--- | :--- | :--- |
| P7 | ¿Qué pasa cuando termina el ciclo lectivo? Por ejemplo, ¿copiar un curso al año siguiente? | Se archiva el curso viejo y se crea uno nuevo | spec |
| P9 | Ya confirmaste que cada una ve solo lo suyo. ¿Alguna vez necesitan compartir un curso? | No se comparten | spec |
| P12 | ¿Quiere exportar las notas (Excel, PDF)? | No en v1 | spec |

Detalle técnico: [`spec.md`](./spec.md). Lo que falta hacer: [`pendientes.md`](./pendientes.md).
