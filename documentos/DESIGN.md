# Diseño — Gestora de Alumnos

> **Estado: Propuesto** hasta que Mateo lo apruebe. Se mira en `/_diseno` (solo en desarrollo, datos inventados).

## Dirección

Un escritorio de papel cálido donde **cada curso es una carpeta** del color que ella elige. Las carpetas son lo único muy colorido; todo lo demás es neutro tibio, para que doce colores convivan y las notas se lean de un vistazo. Es una herramienta que se abre entre clases: sin portada, sin adornos, con letra grande y clara. Parte del tema *Coral* de la skill Hallmark (gris tibio, hoja blanca, tinta coral, luz desde la izquierda), sin sus texturas ni su tipografía.

## Paleta

Los valores viven en `client/src/index.css` (variables CSS); ningún componente escribe un color propio.

| Rol | Token | Uso |
| :--- | :--- | :--- |
| Fondo, hoja, hueco | `paper`, `sheet`, `paper-3` | Escritorio; tarjetas, tabla y panel; hover y avisos |
| Texto | `ink`, `ink-2`, `muted` | Principal, secundario, ayudas y encabezados |
| Líneas | `rule`, `edge` | Separadores; borde de campos (3:1) |
| Principal (coral) | `accent`, `accent-soft` | Botón principal, foco, enlace, alumno abierto |
| Estados | `pass`, `fail`, `absent` | Aprobado, no aprobado y error, ausente |

- **Claro y oscuro:** `data-theme` en `<html>`; se sigue lo guardado en `localStorage` (`gestora.theme`), claro por defecto.
- **Color principal:** se cambiará pisando `--accent-seed`. La luminosidad está fijada en los tokens, así que el texto del botón sigue siendo legible con cualquier color.
- **Carpetas** (`core/design/courseColors.ts`): Coral, Naranja, Mostaza, Lima, Verde, Menta, Celeste, Azul, Lavanda, Ciruela, Rosa y Arena. Cada uno tiene fondo y texto para claro y oscuro, con contraste AA probado. Se guarda el `#RRGGBB` del fondo claro.
- **Íconos** (`core/design/courseIcons.ts`): 24 de `lucide-react` (materias y genéricos). Se guarda el `id`.

## Tipografía

**Atkinson Hyperlegible Next** (alojada en la app, `@fontsource-variable`), la única familia. Está pensada para que no se confundan 1, l, I, 0 y O, y trae cifras tabulares: las notas quedan alineadas.

| Uso | Tamaño | Peso |
| :--- | :--- | :--- |
| Año y división en la carpeta | 36px | 700 |
| Título de pantalla | 28px | 700 |
| Título de panel o sección | 23px | 700 |
| Texto y campos | 16px | 400 |
| Botones y rótulos | 15px | 600 |
| Ayudas y encabezados de columna | 13px | 400 o 600 |

Sin mayúsculas sostenidas ni letra espaciada.

## Espacios y medidas

- Escala de 4px (la de Tailwind). Contenido centrado, hasta 1280px.
- Controles de **44px** de alto en todas las pantallas.
- Radios: 6px campos y botones, 10px hojas y carpetas.
- Elevación: un filete y una sombra corta hacia la derecha; en oscuro, solo filete y luminosidad.
- Cortes: debajo de 768px la tabla pasa a una ficha por alumno; debajo de 1024px el panel ocupa la pantalla. En notebook el panel mide 448px y la página se angosta para dejarle lugar.

## Componentes (`client/src/core/components`)

- **Botón:** un solo principal por pantalla; `secondary` para lo demás y `quiet` para lo menor. `loading` lo bloquea sin cambiar el texto.
- **Campos:** rótulo siempre visible (`hideLabel` solo en grillas con encabezado), ayuda y error debajo, con ícono.
- **Carpeta (`CourseCard`):** toda es un enlace. Año y división es lo más grande.
- **Panel (`SidePanel`):** no es modal; Esc cierra y el foco vuelve a quien lo abrió. Se usa dentro de `WithSidePanel`, con `key` por registro.
- **Confirmación (`ConfirmDialog`):** `<dialog>` nativo; empieza en Cancelar.
- **Notas (`GradeBadge`):** se distinguen sin color: aprobado con tilde y fondo; no aprobado con cruz y borde lleno; ausente "Aus." con borde punteado; sin nota, una rayita.
- **Vacío, aviso y carga:** `EmptyState` dice qué falta y ofrece una acción; `Notice` (`floating` para avisos breves); `Skeleton` con la forma de lo que viene.
- **Movimiento:** solo estado (120ms). La carpeta sube al pasar el mouse; con "reducir movimiento" no se anima.

## Sí y no

| Sí | No |
| :--- | :--- |
| Texto corto, con voseo ("Creá el primero") | Jerga, inglés o signos de exclamación |
| El color de carpeta solo en la carpeta y su encabezado | Usar colores de carpeta para estados o botones |
| Color más forma o texto para avisar algo | Depender solo del color |
| Editar en el panel, con la lista a la vista | Abrir otra pestaña o un modal para editar |
| Una hoja por cosa | Tarjetas dentro de tarjetas, degradés, emojis como íconos |
| Agregar un token antes que un valor suelto | Escribir colores o fuentes en un componente |
