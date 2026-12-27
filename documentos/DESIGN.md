# Diseño — Gestora de Alumnos

> **Estado: Confirmado** por Mateo (2026-12-25): "Está todo aprobado el diseño". Las reglas que sumó la revisión con `impeccable` van marcadas *(revisión)*; las de *(fase 6)* y *(sesión 05)* son posteriores a esa aprobación y siguen **Propuestas**. Se mira en `/_diseno` (solo en desarrollo, datos inventados).

## Dirección

Un escritorio de papel cálido donde **cada curso es una carpeta** del color que ella elige. Las carpetas son lo único muy colorido; todo lo demás es neutro tibio, para que doce colores convivan y las notas se lean de un vistazo. Es una herramienta que se abre entre clases: sin portada, sin adornos, con letra grande y clara. Parte del tema *Coral* de la skill Hallmark (gris tibio, hoja blanca, tinta coral, luz desde la izquierda), sin sus texturas ni su tipografía. El fondo crema es a propósito: el detector de `impeccable` lo marca y se descarta.

## Paleta

Los valores viven en `client/src/index.css` (variables CSS); ningún componente escribe un color propio.

| Rol | Token | Uso |
| :--- | :--- | :--- |
| Fondo, hoja, hueco | `paper`, `sheet`, `paper-3` | Escritorio; tarjetas, tabla y panel; hover y avisos |
| Texto | `ink`, `ink-2`, `muted` | Principal, secundario, ayudas y encabezados |
| Líneas | `rule`, `edge` | Separadores; borde de campos (3:1) y sombra de "hay más" |
| Principal (coral) | `accent`, `accent-soft` | Botón principal, foco, enlace, alumno abierto |
| Estados | `pass`, `fail`, `absent` | Aprobado, no aprobado, error y borrado definitivo; ausente |

- **Claro y oscuro:** `data-theme` en `<html>`; se sigue lo guardado en `localStorage` (`gestora.theme`), claro por defecto.
- Color principal: se elige en Preferencias entre Coral (el de la app), Frambuesa, Ciruela, Violeta, Azul y Petróleo (core/design/accentColors.ts). Solo pisa --accent-seed; la luminosidad la fijan los tokens y cada color tiene el contraste AA probado en claro y oscuro. No hay color libre. Las carpetas y las notas no cambian. *(fase 6)*
- **Carpetas** (`core/design/courseColors.ts`): Coral, Naranja, Mostaza, Lima, Verde, Menta, Celeste, Azul, Lavanda, Ciruela, Rosa y Arena. Cada uno tiene fondo y texto para claro y oscuro, con contraste AA probado. Se guarda el `#RRGGBB` del fondo claro.
- **Íconos** (`core/design/courseIcons.ts`): 24 de `lucide-react` (materias y genéricos). Se guarda el `id`.

## Tipografía

**Atkinson Hyperlegible Next** (alojada en la app, `@fontsource-variable`), la única familia. Está pensada para que no se confundan 1, l, I, 0 y O, y trae cifras tabulares: las notas quedan alineadas.

| Uso | Tamaño | Peso |
| :--- | :--- | :--- |
| Año y división en la carpeta (23px si pasa de 16 letras) | 36px | 700 |
| Título de pantalla | 28px | 700 |
| Título de panel o sección | 23px | 700 |
| Texto y campos | 16px | 400 |
| Botones y rótulos | 15px | 600 |
| Ayudas y encabezados de columna | 13px | 400 o 600 |

Sin mayúsculas sostenidas ni letra espaciada.

## Espacios y medidas

- Escala de 4px (la de Tailwind). Contenido centrado, hasta 1280px.
- Controles de **44px** de alto. Única excepción *(revisión)*: los casilleros de notas miden 36px **con mouse**, así los 8 núcleos entran en una notebook de 1366x768; con el dedo siguen en 44px.
- Radios: 6px campos y botones, 10px hojas y carpetas.
- Elevación: un filete y una sombra corta hacia la derecha; en oscuro, solo filete y luminosidad.
- Cortes: debajo de 768px la tabla pasa a una ficha por alumno; debajo de 1024px el panel ocupa la pantalla. En notebook el panel mide 448px y la página se angosta para dejarle lugar.
- En el teléfono, las acciones del curso: la principal a lo ancho y las otras de a dos *(revisión)*.

## Componentes (`client/src/core/components`)

- **Botón:** un solo principal por pantalla; `secondary` para lo demás y `quiet` para lo menor. `loading` lo bloquea sin cambiar el texto. `danger` (fondo rojo) es solo para confirmar lo que no se puede deshacer. *(sesión 05)*
- **Campos:** rótulo siempre visible (`hideLabel` solo en grillas con encabezado), ayuda y error debajo, con ícono.
- **Carpeta (`CourseCard`):** toda es un enlace. Año y división es lo más grande. Los nombres se leen enteros: la carpeta crece *(revisión)*.
- Agarradera: arriba a la derecha de la carpeta, con los colores de la carpeta y 44px. Solo aparece si hay al menos dos carpetas a la vista. *(fase 6)*
- Filtros: selectores Colegio y Ciclo lectivo en la cabecera del panel; con filtro puesto, una línea dice cuántos se ven y ofrece 'Quitar filtros'. *(fase 6)*
- Preferencias: una hoja por cosa (Apariencia, Tu cuenta, Sesiones). La de **Sesiones** tiene un solo botón secundario, "Cerrar sesión en todos los dispositivos": pide confirmar, avisa que los otros pueden tardar hasta 15 minutos y, si falla, dice que no pudimos confirmar que se cerraran. *(fase 6)*
- **Panel (`SidePanel`):** no es modal; Esc cierra y el foco vuelve a quien lo abrió. Se usa dentro de `WithSidePanel`, con `key` por registro.
- **Confirmación (`ConfirmDialog`):** `<dialog>` nativo; empieza en Cancelar.
- **Eliminar para siempre (`DeleteDialog`):** borde rojo y triángulo de aviso, dice qué se pierde y que no se puede deshacer. Empieza con el foco en el campo y el botón se habilita recién al escribir el apellido, o el año y división; en un curso, además, después de contar sus alumnos. Con el pedido en camino no se cierra (en un curso, tampoco responde "atrás"); si falla, el error queda adentro y se reintenta. El botón que lo abre es `quiet` con texto rojo, y solo aparece en lo archivado. *(sesión 05)*
- **Observaciones:** en el panel del alumno, un área de texto alta que se puede agrandar. Hasta que se leen hay un esqueleto. "Guardar" y "Cancelar" aparecen solo si hay cambios, y desde 4500 caracteres, el contador. En lo archivado se leen como texto. *(sesión 05)*
- **Demo:** en el ingreso y el registro, separado por una línea, "Probar sin registrarte" (`secondary`) con "Con datos inventados. Se borra en 24 horas.". Adentro, una franja bajo el encabezado dice el día y la hora en que se borra y ofrece "Crear mi cuenta", que sale de la demo. El menú y Preferencias no muestran su email, ni "Cerrar sesión en todos los dispositivos". *(sesión 05)*
- **Ingreso y registro:** debajo del nombre, una línea dice qué es: "Cursos, alumnos y notas por núcleo, para profesoras de secundario." Sale también en las otras pantallas sin sesión que comparten ese marco. (**Propuesto**) *(sesión 05)*
- **Notas (`GradeBadge`):** se distinguen sin color: aprobado con tilde y fondo; no aprobado con cruz y borde lleno; ausente "Aus." con borde punteado; sin nota, una rayita.
- **Vacío, aviso y carga:** `EmptyState` dice qué falta y ofrece una acción; `Notice` (`floating` para avisos breves); `Skeleton` con la forma de lo que viene.
- **Movimiento:** solo estado (120ms). La carpeta sube al pasar el mouse; con "reducir movimiento" no se anima.

## Cargar notas y no perderlas *(revisión)*

- Un casillero muestra su estado: puntos (espera: un 1 puede ser un 10), rueda (guardando), tilde, o signo de error. Un fallo se ve junto a su fila, con Reintentar y Descartar.
- **Toda la clase:** Av Pág y Re Pág, o Siguiente y Anterior, pasan de alumno sin salir del casillero. La ayuda lo dice, debajo de la tabla.
- Si la sesión vence, el ingreso lo dice, y avisa si quedó algo sin guardar.
- Si las columnas no entran, se dice en texto, con una sombra en el borde.
- Cada pantalla tiene su título de pestaña, nunca con nombres de alumnos.

## Sí y no

| Sí | No |
| :--- | :--- |
| Texto corto, con voseo ("Creá el primero") | Jerga, inglés o signos de exclamación |
| El color de carpeta solo en la carpeta y su encabezado | Usar colores de carpeta para estados o botones |
| Color más forma o texto para avisar algo | Depender solo del color |
| Editar en el panel, con la lista a la vista | Abrir otra pestaña o un modal para editar |
| Una hoja por cosa | Tarjetas dentro de tarjetas, degradés de adorno, emojis como íconos |
| Agregar un token antes que un valor suelto | Escribir colores o fuentes en un componente |
