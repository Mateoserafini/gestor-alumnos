# Entrada para el portafolio

Lista para pegar en `matuserafini-dev`, en `src/i18n/ui.ts`: un objeto en `es.projects.items` y otro en `en.projects.items`. Pegala **después de publicar**, para que el link muestre lo que dice.

## Imagen

| Dato | Valor |
| :--- | :--- |
| Ruta | `src/assets/shots/gestora-alumnos.png` |
| Archivo listo | [`capturas/portfolio.png`](capturas/portfolio.png): copiarlo a esa ruta con ese nombre |
| Formato | PNG: `ProjectShot.astro` solo busca `*.png`, así que las `.webp` del README no sirven tal cual |
| Tamaño | 1440 × 900 (se muestra a 480, 720 o 1080 px de ancho) |
| Contenido | El panel de cursos en tema claro, con los datos inventados de la demo |

## Español

```ts
{
  id: 'gestora-alumnos',
  name: 'Gestora de Alumnos',
  lead: 'App web (PWA) para que profesoras de secundario lleven sus cursos, alumnos y notas por núcleo, con observaciones de cada alumno, desde la notebook o el celular. Tiene una demo para recorrerla sin registrarse.',
  facts: [
    { dt: 'Rol', dd: 'Desarrollador principal. La diseñé y la construí para una profesora que trabaja en varios colegios y necesitaba sus cursos y notas en un solo lugar.' },
    { dt: 'Arquitectura', dd: 'Monorepo pnpm con <code>@gestora/shared</code> para los esquemas Zod y el cálculo de la nota final, y la API como una sola función en Vercel.' },
    { dt: 'Stack', dd: 'React 19, TypeScript, Tailwind 4 y Vite en el frontend; Express 5, PostgreSQL (Neon) y Drizzle en el backend.' },
    { dt: 'Acceso', dd: 'JWT (access en memoria y refresh rotativo en cookie httpOnly), Google, verificación por email con Resend y demos que vencen a las 24 horas.' },
    { dt: 'Calidad y deploy', dd: 'Vitest, Supertest y Playwright; CI en GitHub Actions; desplegado en Vercel.' },
  ],
  links: [
    { href: 'https://gestora-alumnos.matuserafini.com', label: 'Ver app en vivo' },
    { href: 'https://github.com/Mateoserafini/gestor-alumnos', label: 'Ver código' },
  ],
  shot: { alt: 'Captura de Gestora de Alumnos: panel de cursos' },
},
```

## English

```ts
{
  id: 'gestora-alumnos',
  name: 'Gestora de Alumnos',
  lead: 'Web app (PWA) for high school teachers to keep their courses, students and per-unit grades, with notes on each student, from a laptop or a phone. A demo lets you try it without signing up. The interface is in Spanish.',
  facts: [
    { dt: 'Role', dd: 'Lead developer. I designed and built it for a teacher who works at several schools and needed her courses and grades in one place.' },
    { dt: 'Architecture', dd: 'pnpm monorepo with <code>@gestora/shared</code> for Zod schemas and the final grade rule, and the API as a single function on Vercel.' },
    { dt: 'Stack', dd: 'React 19, TypeScript, Tailwind 4 and Vite on the frontend; Express 5, PostgreSQL (Neon) and Drizzle on the backend.' },
    { dt: 'Auth', dd: 'JWT (in-memory access token and rotating httpOnly refresh cookie), Google sign-in, email verification via Resend, and demos that expire after 24 hours.' },
    { dt: 'Quality and deploy', dd: 'Vitest, Supertest and Playwright; GitHub Actions CI; hosted on Vercel.' },
  ],
  links: [
    { href: 'https://gestora-alumnos.matuserafini.com', label: 'Live app' },
    { href: 'https://github.com/Mateoserafini/gestor-alumnos', label: 'Source code' },
  ],
  shot: { alt: 'Screenshot of Gestora de Alumnos: course dashboard' },
},
```
