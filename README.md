# Gestora de Alumnos

Aplicación web para que una profesora de secundario organice sus cursos y alumnos y lleve sus notas por núcleo, desde la notebook o el celular.

**App publicada:** <https://gestora-alumnos.matuserafini.com>

**Estado:** publicados cursos, alumnos, notas, orden y filtros, tema, app instalable e ingreso con Google. El mail para crear cuentas y recuperar la contraseña está encendido; falta ver uno en una casilla real ([roadmap](./documentos/roadmap.md)).

## Probarla en local

Hace falta Node 26, pnpm y Docker abierto.

```bash
pnpm install
pnpm db:up
pnpm db:migrate
pnpm db:seed
pnpm dev
```

Abrí <http://localhost:5174> y entrá con la cuenta demo local (datos inventados): `pnpm db:seed` muestra cómo.

Para correr todas las pruebas, la primera vez instalá el navegador y después usá el comando único:

```bash
pnpm exec playwright install chromium
pnpm gate
```

## Documentación

- [Visión y alcance](./documentos/intent.md)
- [Roadmap](./documentos/roadmap.md)
- [Especificación técnica](./documentos/spec.md)
- [Diseño](./documentos/DESIGN.md)
- [Pendientes](./documentos/pendientes.md)
- [Índice de documentos](./documentos/README.md)
- [Reglas de trabajo para el asistente](./CLAUDE.md)
