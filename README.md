# Gestora de Alumnos

Aplicación web para que una profesora de secundario organice sus cursos y alumnos y lleve sus notas por núcleo, desde la notebook o el celular.

**Estado:** funciona en local (cuentas, cursos, alumnos y notas). Todavía no está publicada ni es instalable ([roadmap](./documentos/roadmap.md)).

## Probarla en local

Hace falta Node 26, pnpm y Docker abierto.

```bash
pnpm install
pnpm db:up
pnpm db:migrate
pnpm db:seed
pnpm dev
```

Abrí <http://localhost:5174> y entrá con la cuenta demo (datos inventados): `demo@gestora.test` / `demo-gestora-2026`.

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
