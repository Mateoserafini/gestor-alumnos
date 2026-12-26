// El server de las pruebas de punta a punta: la app de siempre, con los mails en memoria y una ruta
// para leer sus links. Nada de lo que se publica importa este archivo (`app.ts`, `main.ts` y
// `vercel.ts` no lo conocen).
import express from 'express';
import { createApp } from '../app';
import { getEnv, isProduction } from '../config/env';

const { DATABASE_URL, PORT } = getEnv();
if (isProduction() || !new URL(DATABASE_URL).pathname.startsWith('/gestor_test')) {
  throw new Error('El server de pruebas solo corre en local contra una base de pruebas.');
}

const links = new Map<string, string>();
const app = express();
app.get('/__e2e/link', (req, res) => {
  res.json({ link: links.get(String(req.query.to)) ?? null });
});
app.use(
  createApp({
    mailer: async ({ to, link }) => void links.set(to, link),
    google: null,
    // Varios registros a la vez con el costo real agotan las esperas en una máquina ocupada.
    passwordCost: 4,
  }),
);
app.listen(PORT, () => {
  console.log(`API de pruebas en http://localhost:${PORT}/api/v1`);
});
